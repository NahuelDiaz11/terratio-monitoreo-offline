'use client';

import { useCallback, useEffect, useState } from 'react';
import { db } from '@/lib/db/database';
import { compressCameraPhoto } from '@/lib/media/image-compressor';
import { registerBackgroundSyncTag } from '@/lib/pwa/register-sw';
import { syncManager, SyncSummary } from '@/lib/sync/sync-manager';
import { generateUuidV4 } from '@/lib/utils/uuid';
import { GeoPosition, LocalMonitoringRecord, PestType } from '@/types/domain';

export interface CreateLocalMonitoringInput {
  fieldId: number;
  fieldName: string;
  pest: PestType;
  count: number;
  observation?: string;
  photoFile?: File | null;
  position?: GeoPosition | null;
}

export interface UseMonitoringRecordsResult {
  records: LocalMonitoringRecord[];
  pendingCount: number;
  errorCount: number;
  isSyncing: boolean;
  lastSummary: SyncSummary | null;
  createRecord: (input: CreateLocalMonitoringInput) => Promise<LocalMonitoringRecord>;
  syncNow: (includeErrors?: boolean) => Promise<SyncSummary>;
  retryRecord: (id: string) => Promise<SyncSummary>;
  deleteLocalRecord: (id: string) => Promise<void>;
}

export function useMonitoringRecords(isOnline: boolean): UseMonitoringRecordsResult {
  const [records, setRecords] = useState<LocalMonitoringRecord[]>([]);
  const [isSyncing, setIsSyncing] = useState(syncManager.isSyncing);
  const [lastSummary, setLastSummary] = useState<SyncSummary | null>(null);

  const reloadRecords = useCallback(async () => {
    const all = await db.monitoringRecords.orderBy('recordedAt').reverse().toArray();
    setRecords(all);
  }, []);

  useEffect(() => {
    reloadRecords();

    const unsubscribe = syncManager.subscribe((syncing, summary) => {
      setIsSyncing(syncing);
      if (summary) {
        setLastSummary(summary);
      }
      reloadRecords();
    });

    return unsubscribe;
  }, [reloadRecords]);

  // Sincronización automática al recuperar conexión o volver a primer plano (clave en iOS)
  useEffect(() => {
    if (isOnline) {
      syncManager.syncPending().then(() => reloadRecords());
    }
  }, [isOnline, reloadRecords]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        syncManager.syncPending().then(() => reloadRecords());
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [reloadRecords]);

  const createRecord = useCallback(
    async (input: CreateLocalMonitoringInput): Promise<LocalMonitoringRecord> => {
      let photoData: ArrayBuffer | undefined;
      let photoMimeType: string | undefined;
      let photoFileName: string | undefined;

      if (input.photoFile) {
        const compressed = await compressCameraPhoto(input.photoFile);
        photoData = compressed.buffer;
        photoMimeType = compressed.mimeType;
        photoFileName = compressed.fileName;
      }

      const record: LocalMonitoringRecord = {
        id: generateUuidV4(),
        fieldId: input.fieldId,
        fieldName: input.fieldName,
        pest: input.pest,
        count: input.count,
        observation: input.observation?.trim() || undefined,
        photoData,
        photoMimeType,
        photoFileName,
        latitude: input.position?.latitude,
        longitude: input.position?.longitude,
        accuracy: input.position?.accuracy,
        recordedAt: new Date().toISOString(),
        syncStatus: 'pending',
        syncAttempts: 0,
      };

      // 1. Guardado inmediato en IndexedDB (incluso sin señal)
      await db.monitoringRecords.put(record);
      await reloadRecords();

      // 2. Registrar Background Sync si el navegador lo soporta (Android Chrome)
      registerBackgroundSyncTag();

      // 3. Si hay conexión, intentar sincronizar en el momento
      if (typeof navigator === 'undefined' || navigator.onLine) {
        syncManager.syncPending().then(() => reloadRecords());
      }

      return record;
    },
    [reloadRecords],
  );

  const syncNow = useCallback(
    async (includeErrors = false): Promise<SyncSummary> => {
      const summary = await syncManager.syncPending({ includeErrors });
      await reloadRecords();
      return summary;
    },
    [reloadRecords],
  );

  const retryRecord = useCallback(
    async (id: string): Promise<SyncSummary> => {
      const summary = await syncManager.retryRecord(id);
      await reloadRecords();
      return summary;
    },
    [reloadRecords],
  );

  const deleteLocalRecord = useCallback(
    async (id: string) => {
      await db.monitoringRecords.delete(id);
      await reloadRecords();
    },
    [reloadRecords],
  );

  const pendingCount = records.filter(
    (r) => r.syncStatus === 'pending' || r.syncStatus === 'syncing',
  ).length;
  const errorCount = records.filter((r) => r.syncStatus === 'error').length;

  return {
    records,
    pendingCount,
    errorCount,
    isSyncing,
    lastSummary,
    createRecord,
    syncNow,
    retryRecord,
    deleteLocalRecord,
  };
}
