'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Clock, Loader2, RefreshCw, WifiOff, X } from 'lucide-react';
import { fetchFieldHistoryFromApi, resolveUploadUrl } from '@/lib/api/client';
import { db } from '@/lib/db/database';
import { Field, LocalMonitoringRecord, RemoteMonitoringRecord } from '@/types/domain';

interface FieldHistorySheetProps {
  field: Field | null;
  isOnline: boolean;
  localPendingForField: LocalMonitoringRecord[];
  onClose: () => void;
  onUseFieldInForm: (field: Field) => void;
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function FieldHistorySheet({
  field,
  isOnline,
  localPendingForField,
  onClose,
  onUseFieldInForm,
}: FieldHistorySheetProps) {
  const [records, setRecords] = useState<RemoteMonitoringRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fromCacheAt, setFromCacheAt] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!field) return;
    const targetField = field;
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      setFromCacheAt(null);

      // Primero cargar caché local si existe para respuesta instantánea
      const cached = await db.fieldHistories.get(targetField.id);
      if (!cancelled && cached) {
        setRecords(cached.records);
        setFromCacheAt(cached.fetchedAt);
      }

      if (!isOnline) {
        if (!cancelled) {
          setLoading(false);
          if (!cached) {
            setRecords([]);
            setError('Sin conexión y sin historial cacheado todavía para este lote.');
          }
        }
        return;
      }

      try {
        const res = await fetchFieldHistoryFromApi(targetField.id);
        if (cancelled) return;
        setRecords(res.records);
        setFromCacheAt(null);
        await db.fieldHistories.put({
          fieldId: targetField.id,
          fieldName: targetField.nombre,
          cultivo: targetField.cultivo,
          records: res.records,
          fetchedAt: new Date().toISOString(),
        });
      } catch (err) {
        if (cancelled) return;
        if (!cached) {
          setRecords([]);
          setError(
            err instanceof Error
              ? err.message
              : 'No se pudo consultar el historial en el servidor.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [field, isOnline, reloadTick]);

  if (!field || typeof document === 'undefined') return null;

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{ position: 'fixed', inset: 0, zIndex: 9999 }}
      className="flex items-start justify-center overflow-y-auto bg-slate-900/55 px-3 pb-6 pt-6 backdrop-blur-[1px] sm:pt-10"
    >
      <div className="flex max-h-[84vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">{field.nombre}</h2>
              <span className="rounded-full bg-terratio-50 px-2.5 py-0.5 text-xs font-semibold text-terratio-700">
                {field.cultivo} · #{field.id}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Historial de monitoreos (del más nuevo al más viejo)
            </p>
          </div>
          <div className="flex items-center gap-1">
            {isOnline && (
              <button
                type="button"
                onClick={() => setReloadTick((n) => n + 1)}
                disabled={loading}
                aria-label="Actualizar historial"
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {fromCacheAt && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <WifiOff className="h-4 w-4 shrink-0" />
              Mostrando copia cacheada el {formatDateTime(fromCacheAt)}.
            </div>
          )}

          {/* Local pending records not yet on server */}
          {localPendingForField.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                <Clock className="h-3.5 w-3.5" />
                {localPendingForField.length} carga{localPendingForField.length === 1 ? '' : 's'} local
                {localPendingForField.length === 1 ? '' : 'es'} pendiente
                {localPendingForField.length === 1 ? '' : 's'} de sincronizar
              </p>
              <div className="space-y-1.5">
                {localPendingForField.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-xs text-slate-800"
                  >
                    <span className="font-semibold">
                      {rec.pest}: {rec.count}
                    </span>
                    <span className="text-slate-500">{formatDateTime(rec.recordedAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {loading && records.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Consultando historial en el servidor...
            </div>
          ) : error && records.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-600">
              {error}
            </div>
          ) : records.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
              Sin registros sincronizados en el servidor para este lote todavía.
            </div>
          ) : (
            <div className="space-y-2.5">
              {records.map((rec) => {
                const photoUrl = resolveUploadUrl(rec.photoUrl);
                return (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-terratio-800">
                        {rec.pest} · Conteo: {rec.count}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {formatDateTime(rec.recordedAt)}
                      </span>
                    </div>
                    {rec.observation && (
                      <p className="mt-1.5 text-xs text-slate-700">{rec.observation}</p>
                    )}
                    {photoUrl && (
                      <a
                        href={photoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 block overflow-hidden rounded-lg border border-slate-200 bg-white"
                      >
                        <img
                          src={photoUrl}
                          alt={`Foto de ${rec.pest}`}
                          className="h-36 w-full object-cover"
                        />
                        <div className="flex items-center gap-1 px-2.5 py-1 text-[11px] text-slate-600">
                          <Camera className="h-3 w-3" />
                          Abrir foto completa
                        </div>
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-slate-200 px-5 py-3">
          <button
            type="button"
            onClick={() => {
              onUseFieldInForm(field);
              onClose();
            }}
            className="w-full rounded-xl bg-terratio-700 py-3 text-sm font-semibold text-white active:scale-[0.99]"
          >
            Cargar monitoreo en {field.nombre}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
