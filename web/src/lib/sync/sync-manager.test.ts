import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHttpError } from '@/lib/api/client';
import { TerratioDatabase } from '@/lib/db/database';
import { LocalMonitoringRecord } from '@/types/domain';
import { SyncManager } from './sync-manager';

function makeRecord(overrides: Partial<LocalMonitoringRecord> = {}): LocalMonitoringRecord {
  return {
    id: overrides.id ?? '11111111-1111-4111-8111-111111111111',
    fieldId: 1,
    fieldName: 'La Loma 1',
    pest: 'Chinche',
    count: 8,
    recordedAt: '2026-12-10T10:00:00.000Z',
    syncStatus: 'pending',
    syncAttempts: 0,
    ...overrides,
  };
}

describe('SyncManager (offline-first, idempotencia y tolerancia a cortes)', () => {
  let testDb: TerratioDatabase;

  beforeEach(() => {
    testDb = new TerratioDatabase(`test-sync-${Math.random().toString(36).slice(2)}`);
  });

  afterEach(async () => {
    await testDb.delete();
  });

  it('sincroniza cargas pendientes en orden cronológico y las marca como synced', async () => {
    await testDb.monitoringRecords.bulkPut([
      makeRecord({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', recordedAt: '2026-12-10T10:05:00.000Z' }),
      makeRecord({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', recordedAt: '2026-12-10T10:01:00.000Z' }),
    ]);

    const sentIds: string[] = [];
    const manager = new SyncManager(testDb, async (rec) => {
      sentIds.push(rec.id);
      return {
        id: rec.id,
        fieldId: rec.fieldId,
        pest: rec.pest,
        count: rec.count,
        observation: null,
        photoUrl: null,
        latitude: null,
        longitude: null,
        accuracy: null,
        recordedAt: rec.recordedAt,
        createdAt: new Date().toISOString(),
      };
    });

    const result = await manager.syncPending();

    expect(result.synced).toBe(2);
    expect(result.failed).toBe(0);
    expect(sentIds).toEqual([
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    ]);

    const all = await testDb.monitoringRecords.toArray();
    expect(all.every((r) => r.syncStatus === 'synced')).toBe(true);
  });

  it('si se corta la red a mitad de camino, no pierde cargas y completa al volver la señal sin duplicar', async () => {
    await testDb.monitoringRecords.bulkPut([
      makeRecord({ id: '11111111-1111-4111-8111-111111111111', recordedAt: '2026-12-10T10:01:00.000Z' }),
      makeRecord({ id: '22222222-2222-4222-8222-222222222222', recordedAt: '2026-12-10T10:02:00.000Z' }),
    ]);

    const serverStore = new Map<string, LocalMonitoringRecord>();
    let shouldDropOnSecond = true;

    const manager = new SyncManager(testDb, async (rec) => {
      if (rec.id.startsWith('2222') && shouldDropOnSecond) {
        // Simula corte de red justo después de que el servidor recibió y guardó el dato
        serverStore.set(rec.id, rec);
        throw new TypeError('Failed to fetch');
      }
      serverStore.set(rec.id, rec);
      return {
        id: rec.id,
        fieldId: rec.fieldId,
        pest: rec.pest,
        count: rec.count,
        observation: null,
        photoUrl: null,
        latitude: null,
        longitude: null,
        accuracy: null,
        recordedAt: rec.recordedAt,
        createdAt: new Date().toISOString(),
      };
    });

    // Primer intento: sincroniza #1, se corta red en #2
    const firstRun = await manager.syncPending();
    expect(firstRun.synced).toBe(1);
    expect(firstRun.stoppedByNetwork).toBe(true);

    const rec1 = await testDb.monitoringRecords.get('11111111-1111-4111-8111-111111111111');
    const rec2 = await testDb.monitoringRecords.get('22222222-2222-4222-8222-222222222222');
    expect(rec1?.syncStatus).toBe('synced');
    expect(rec2?.syncStatus).toBe('pending'); // Queda pendiente para reintento

    // Vuelve la red: solo reenvía #2 (con el mismo UUID) y el servidor no lo duplica
    shouldDropOnSecond = false;
    const secondRun = await manager.syncPending();
    expect(secondRun.attempted).toBe(1);
    expect(secondRun.synced).toBe(1);
    expect(serverStore.size).toBe(2);
  });

  it('evita envíos concurrentes duplicados mediante mutex cuando se dispara dos veces a la vez', async () => {
    await testDb.monitoringRecords.put(makeRecord());

    const postSpy = vi.fn(async (rec: LocalMonitoringRecord) => {
      await new Promise((r) => setTimeout(r, 30));
      return {
        id: rec.id,
        fieldId: rec.fieldId,
        pest: rec.pest,
        count: rec.count,
        observation: null,
        photoUrl: null,
        latitude: null,
        longitude: null,
        accuracy: null,
        recordedAt: rec.recordedAt,
        createdAt: new Date().toISOString(),
      };
    });

    const manager = new SyncManager(testDb, postSpy);

    const [r1, r2] = await Promise.all([manager.syncPending(), manager.syncPending()]);

    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(r1.synced).toBe(1);
    expect(r2.synced).toBe(1);
  });

  it('marca errores 4xx de validación como error sin bloquear el resto de la cola', async () => {
    await testDb.monitoringRecords.bulkPut([
      makeRecord({ id: '11111111-1111-4111-8111-111111111111', fieldId: 999, recordedAt: '2026-12-10T10:01:00.000Z' }),
      makeRecord({ id: '22222222-2222-4222-8222-222222222222', fieldId: 1, recordedAt: '2026-12-10T10:02:00.000Z' }),
    ]);

    const manager = new SyncManager(testDb, async (rec) => {
      if (rec.fieldId === 999) {
        throw new ApiHttpError(400, 'El lote 999 no existe', true);
      }
      return {
        id: rec.id,
        fieldId: rec.fieldId,
        pest: rec.pest,
        count: rec.count,
        observation: null,
        photoUrl: null,
        latitude: null,
        longitude: null,
        accuracy: null,
        recordedAt: rec.recordedAt,
        createdAt: new Date().toISOString(),
      };
    });

    const result = await manager.syncPending();

    expect(result.failed).toBe(1);
    expect(result.synced).toBe(1);
    expect(result.stoppedByNetwork).toBe(false);

    const bad = await testDb.monitoringRecords.get('11111111-1111-4111-8111-111111111111');
    const good = await testDb.monitoringRecords.get('22222222-2222-4222-8222-222222222222');
    expect(bad?.syncStatus).toBe('error');
    expect(bad?.lastError).toContain('999');
    expect(good?.syncStatus).toBe('synced');
  });

  it('recupera registros que quedaron en estado syncing tras un cierre abrupto de la app', async () => {
    await testDb.monitoringRecords.put(makeRecord({ syncStatus: 'syncing' }));

    const manager = new SyncManager(testDb, async (rec) => ({
      id: rec.id,
      fieldId: rec.fieldId,
      pest: rec.pest,
      count: rec.count,
      observation: null,
      photoUrl: null,
      latitude: null,
      longitude: null,
      accuracy: null,
      recordedAt: rec.recordedAt,
      createdAt: new Date().toISOString(),
    }));

    const result = await manager.syncPending();
    expect(result.synced).toBe(1);
    const rec = await testDb.monitoringRecords.get('11111111-1111-4111-8111-111111111111');
    expect(rec?.syncStatus).toBe('synced');
  });
});
