'use client';

import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { resolveUploadUrl } from '@/lib/api/client';
import { LocalMonitoringRecord } from '@/types/domain';

interface RecordsListProps {
  records: LocalMonitoringRecord[];
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  errorCount: number;
  onSyncNow: () => void;
  onRetryRecord: (id: string) => void;
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-AR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function RecordsList({
  records,
  isOnline,
  isSyncing,
  pendingCount,
  errorCount,
  onSyncNow,
  onRetryRecord,
}: RecordsListProps) {
  const syncedCount = records.filter((r) => r.syncStatus === 'synced').length;

  return (
    <div className="space-y-3">
      {/* Sync action header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-900">
            {pendingCount} pendiente{pendingCount === 1 ? '' : 's'}
          </span>
          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-900">
            {syncedCount} sincronizado{syncedCount === 1 ? '' : 's'}
          </span>
          {errorCount > 0 && (
            <span className="rounded-full bg-red-100 px-2.5 py-1 text-red-900">
              {errorCount} error{errorCount === 1 ? '' : 'es'}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onSyncNow}
          disabled={!isOnline || isSyncing || (pendingCount === 0 && errorCount === 0)}
          className="flex items-center gap-1.5 rounded-xl bg-terratio-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm active:scale-95 disabled:opacity-45"
        >
          {isSyncing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          {isSyncing ? 'Sincronizando...' : 'Sincronizar ahora'}
        </button>
      </div>

      {records.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Todavía no cargaste monitoreos en este dispositivo.
        </div>
      ) : (
        <div className="space-y-2.5">
          {records.map((record) => {
            const resolvedPhoto = resolveUploadUrl(record.photoUrl);
            const hasLocalPhoto = Boolean(record.photoData);

            return (
              <div
                key={record.id}
                className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-slate-900">{record.fieldName}</span>
                      <span className="text-slate-300">·</span>
                      <span className="text-sm font-semibold text-terratio-700">
                        {record.pest}: {record.count}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {formatDateTime(record.recordedAt)}
                      {record.accuracy !== undefined ? ` · GPS ±${Math.round(record.accuracy)} m` : ''}
                    </p>
                  </div>

                  {/* Status badge */}
                  {record.syncStatus === 'synced' && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Sincronizado
                    </span>
                  )}
                  {record.syncStatus === 'pending' && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
                      <Clock className="h-3.5 w-3.5" />
                      Pendiente
                    </span>
                  )}
                  {record.syncStatus === 'syncing' && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-blue-100 px-2.5 py-1 text-[11px] font-semibold text-blue-800">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Enviando
                    </span>
                  )}
                  {record.syncStatus === 'error' && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-semibold text-red-800">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Error
                    </span>
                  )}
                </div>

                {record.observation && (
                  <p className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
                    {record.observation}
                  </p>
                )}

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <div className="flex items-center gap-2">
                    {(hasLocalPhoto || resolvedPhoto) && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                        <Camera className="h-3 w-3" />
                        {resolvedPhoto ? (
                          <a
                            href={resolvedPhoto}
                            target="_blank"
                            rel="noreferrer"
                            className="underline"
                          >
                            Ver foto
                          </a>
                        ) : (
                          'Foto guardada offline'
                        )}
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-slate-400">
                      ID {record.id.slice(0, 8)}
                    </span>
                  </div>

                  {record.syncStatus === 'error' && (
                    <button
                      type="button"
                      onClick={() => onRetryRecord(record.id)}
                      disabled={!isOnline || isSyncing}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white active:scale-95 disabled:opacity-45"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reintentar
                    </button>
                  )}
                </div>

                {record.lastError && (
                  <p
                    className={`mt-2 text-xs ${
                      record.syncStatus === 'error' ? 'text-red-700' : 'text-amber-800'
                    }`}
                  >
                    {record.lastError}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
