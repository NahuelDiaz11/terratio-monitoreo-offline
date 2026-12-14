import { ApiHttpError, postMonitoringRecordToApi } from '@/lib/api/client';
import { db, TerratioDatabase } from '@/lib/db/database';
import { LocalMonitoringRecord, RemoteMonitoringRecord } from '@/types/domain';

export interface SyncSummary {
  attempted: number;
  synced: number;
  failed: number;
  stoppedByNetwork: boolean;
}

export type PostRecordFn = (
  record: LocalMonitoringRecord,
) => Promise<RemoteMonitoringRecord & { deduplicated?: boolean }>;

type SyncListener = (isSyncing: boolean, lastSummary?: SyncSummary) => void;

export class SyncManager {
  private activePromise: Promise<SyncSummary> | null = null;
  private listeners = new Set<SyncListener>();

  constructor(
    private readonly database: TerratioDatabase = db,
    private readonly postRecord: PostRecordFn = (record) => postMonitoringRecordToApi(record),
    private readonly isOnlineCheck: () => boolean = () =>
      typeof navigator === 'undefined' ? true : navigator.onLine,
  ) {}

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(isSyncing: boolean, summary?: SyncSummary) {
    for (const listener of this.listeners) {
      listener(isSyncing, summary);
    }
  }

  get isSyncing(): boolean {
    return this.activePromise !== null;
  }

  /**
   * Si la app se cerró abruptamente (o el SO la mató en segundo plano) mientras un registro
   * estaba en estado 'syncing', lo devuelve a 'pending' para que vuelva a enviarse.
   * Como el endpoint POST /monitoring-records es idempotente por UUID, reenviarlo es 100% seguro.
   */
  async recoverInterruptedSyncs(): Promise<number> {
    const stuck = await this.database.monitoringRecords
      .where('syncStatus')
      .equals('syncing')
      .toArray();

    for (const record of stuck) {
      await this.database.monitoringRecords.update(record.id, {
        syncStatus: 'pending',
      });
    }
    return stuck.length;
  }

  /**
   * Marca un registro en estado 'error' como 'pending' nuevamente para reintentarlo.
   */
  async retryRecord(recordId: string): Promise<SyncSummary> {
    await this.database.monitoringRecords.update(recordId, {
      syncStatus: 'pending',
      lastError: undefined,
    });
    return this.syncPending();
  }

  /**
   * Sincroniza secuencialmente todos los registros pendientes.
   * - Usa un mutex en memoria (`activePromise`) para evitar envíos concurrentes duplicados
   *   cuando se disparan a la vez el evento `online`, `visibilitychange` y el botón manual.
   * - Ante un corte de red o error 5xx: devuelve el registro a `pending` (nunca se pierde)
   *   y corta el ciclo para esperar a que vuelva la conectividad.
   * - Ante un error 4xx de validación: marca ese registro como `error` con el mensaje del
   *   servidor y continúa sincronizando el resto de la cola para no bloquear otras cargas.
   */
  async syncPending(options: { includeErrors?: boolean } = {}): Promise<SyncSummary> {
    if (this.activePromise) {
      return this.activePromise;
    }

    const run = async (): Promise<SyncSummary> => {
      const summary: SyncSummary = {
        attempted: 0,
        synced: 0,
        failed: 0,
        stoppedByNetwork: false,
      };

      if (!this.isOnlineCheck()) {
        summary.stoppedByNetwork = true;
        return summary;
      }

      this.notify(true);

      try {
        await this.recoverInterruptedSyncs();

        const statusesToSync = options.includeErrors ? ['pending', 'error'] : ['pending'];
        const queue = await this.database.monitoringRecords
          .where('syncStatus')
          .anyOf(statusesToSync)
          .sortBy('recordedAt');

        for (const record of queue) {
          if (!this.isOnlineCheck()) {
            summary.stoppedByNetwork = true;
            break;
          }

          summary.attempted += 1;
          const nowIso = new Date().toISOString();

          await this.database.monitoringRecords.update(record.id, {
            syncStatus: 'syncing',
            syncAttempts: (record.syncAttempts ?? 0) + 1,
            lastAttemptAt: nowIso,
            lastError: undefined,
          });

          try {
            const remote = await this.postRecord(record);

            // Confirmado por el servidor (201 nuevo o 200 idempotente):
            // marcamos 'synced' y liberamos el ArrayBuffer pesado de la foto local
            // manteniendo photoUrl para no agotar la cuota de IndexedDB en iOS.
            await this.database.monitoringRecords.update(record.id, {
              syncStatus: 'synced',
              syncedAt: new Date().toISOString(),
              photoUrl: remote.photoUrl ?? record.photoUrl,
              photoData: undefined,
              lastError: undefined,
            });
            summary.synced += 1;
          } catch (error) {
            if (error instanceof ApiHttpError && error.isValidationError) {
              // Error 4xx permanente (ej. lote inexistente o dato inválido): marcar error y seguir con la cola
              await this.database.monitoringRecords.update(record.id, {
                syncStatus: 'error',
                lastError: error.message,
              });
              summary.failed += 1;
              continue;
            }

            // Corte de red, timeout o 5xx transitorio: volver a 'pending' para reintentar automáticamente
            const message =
              error instanceof Error
                ? error.message
                : 'Error de red durante la sincronización';

            await this.database.monitoringRecords.update(record.id, {
              syncStatus: 'pending',
              lastError: `Sin conexión o servidor no disponible (${message}). Se reintentará automáticamente.`,
            });
            summary.failed += 1;
            summary.stoppedByNetwork = true;
            break;
          }
        }
      } finally {
        this.activePromise = null;
        this.notify(false, summary);
      }

      return summary;
    };

    this.activePromise = run();
    return this.activePromise;
  }
}

export const syncManager = new SyncManager();
