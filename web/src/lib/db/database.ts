import Dexie, { type Table } from 'dexie';
import { Field, LocalMonitoringRecord, RemoteMonitoringRecord } from '@/types/domain';

export interface CachedFieldHistory {
  fieldId: number;
  fieldName: string;
  cultivo: string;
  records: RemoteMonitoringRecord[];
  fetchedAt: string;
}

export interface AppMetaEntry {
  key: string;
  value: string;
}

export class TerratioDatabase extends Dexie {
  fields!: Table<Field, number>;
  monitoringRecords!: Table<LocalMonitoringRecord, string>;
  fieldHistories!: Table<CachedFieldHistory, number>;
  meta!: Table<AppMetaEntry, string>;

  constructor(name = 'terratio-monitoreo-db') {
    super(name);
    this.version(1).stores({
      fields: 'id, nombre, cultivo',
      monitoringRecords: 'id, fieldId, syncStatus, recordedAt',
      fieldHistories: 'fieldId, fetchedAt',
      meta: 'key',
    });
  }
}

export const db = new TerratioDatabase();

/**
 * Reemplaza atómicamente los lotes en IndexedDB cuando llegan actualizaciones del servidor
 * (nuevos lotes o polígonos redibujados durante la campaña).
 */
export async function replaceCachedFields(
  fields: Field[],
  version: string,
  database: TerratioDatabase = db,
): Promise<void> {
  await database.transaction('rw', database.fields, database.meta, async () => {
    await database.fields.clear();
    if (fields.length > 0) {
      await database.fields.bulkPut(fields);
    }
    await database.meta.put({ key: 'fieldsVersion', value: version });
    await database.meta.put({ key: 'fieldsUpdatedAt', value: new Date().toISOString() });
  });
}

export async function getCachedFieldsMeta(database: TerratioDatabase = db): Promise<{
  version: string | null;
  updatedAt: string | null;
}> {
  const [versionRow, updatedRow] = await Promise.all([
    database.meta.get('fieldsVersion'),
    database.meta.get('fieldsUpdatedAt'),
  ]);
  return {
    version: versionRow?.value ?? null,
    updatedAt: updatedRow?.value ?? null,
  };
}
