'use client';

import { AlertTriangle, CheckCircle2, HelpCircle, MapPinOff, Navigation } from 'lucide-react';
import { Field, FieldDetectionResult, GeoPosition } from '@/types/domain';

interface DetectionBannerProps {
  detection: FieldDetectionResult;
  position: GeoPosition | null;
  selectedField: Field | null;
  gpsError: string | null;
  onPickCandidate: (field: Field) => void;
  onClearSelection: () => void;
  onOpenTestTools: () => void;
}

export default function DetectionBanner({
  detection,
  position,
  selectedField,
  gpsError,
  onPickCandidate,
  onClearSelection,
  onOpenTestTools,
}: DetectionBannerProps) {
  if (detection.status === 'confident' && detection.assignedField) {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-emerald-950">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-semibold">
              Lote detectado: {detection.assignedField.nombre}
            </span>
            <span className="rounded-full bg-emerald-200/80 px-2 py-0.5 text-[11px] font-medium text-emerald-900">
              {detection.assignedField.cultivo}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-emerald-800">{detection.reason}</p>
        </div>
      </div>
    );
  }

  if (detection.status === 'ambiguous' || detection.status === 'uncertain') {
    if (selectedField) {
      return (
        <div className="flex items-start justify-between gap-2.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-teal-950">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-semibold">
                  Lote elegido: {selectedField.nombre}
                </span>
                <span className="rounded-full bg-teal-200/80 px-2 py-0.5 text-[11px] font-medium text-teal-900">
                  {selectedField.cultivo}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-teal-800">
                Confirmado manualmente en zona {detection.status === 'ambiguous' ? 'ambigua' : 'de borde'} (GPS ±
                {Math.round(position?.accuracy ?? 0)} m).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClearSelection}
            className="shrink-0 rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-xs font-semibold text-teal-900 active:scale-95"
          >
            Cambiar
          </button>
        </div>
      );
    }

    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-amber-950">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">
              {detection.status === 'ambiguous'
                ? 'No se asignó lote automáticamente (zona ambigua)'
                : 'Confirmá tu lote (cerca del borde o GPS impreciso)'}
            </p>
            <p className="mt-0.5 text-xs text-amber-900">{detection.reason}</p>
            {detection.candidates.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {detection.candidates.map((candidate) => (
                  <button
                    key={candidate.field.id}
                    type="button"
                    onClick={() => onPickCandidate(candidate.field)}
                    className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm active:scale-95"
                  >
                    Usar {candidate.field.nombre} ({candidate.field.cultivo})
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (detection.status === 'outside') {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-slate-800">
        <MapPinOff className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Fuera de todo lote</p>
          <p className="mt-0.5 text-xs text-slate-600">
            {detection.reason} Podés seleccionar un lote manualmente en el formulario.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-slate-700">
      <div className="flex items-start gap-2.5">
        {gpsError ? (
          <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
        ) : (
          <Navigation className="mt-0.5 h-5 w-5 shrink-0 animate-pulse text-terratio-600" />
        )}
        <div>
          <p className="text-sm font-semibold">
            {gpsError ? 'Sin señal GPS' : 'Buscando ubicación GPS...'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {gpsError ?? (position ? 'Calculando lote...' : 'Podés usar las herramientas de prueba para simular un punto.')}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onOpenTestTools}
        className="shrink-0 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 active:bg-slate-100"
      >
        Simular GPS
      </button>
    </div>
  );
}
