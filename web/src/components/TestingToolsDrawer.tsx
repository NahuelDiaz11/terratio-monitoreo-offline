'use client';

import { FormEvent, useState } from 'react';
import { createPortal } from 'react-dom';
import { Compass, FlaskConical, MapPin, RotateCcw, X } from 'lucide-react';
import { LatLon } from '@/lib/geo/field-translation';
import { MATERIAL_TEST_POINTS } from '@/lib/geo/test-points';
import { GeoPosition } from '@/types/domain';

interface TestingToolsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  realPosition: GeoPosition | null;
  simulatedPosition: GeoPosition | null;
  translationAnchor: LatLon | null;
  onSetSimulatedPosition: (input: {
    latitude: number;
    longitude: number;
    accuracy: number;
    label?: string;
  }) => void;
  onClearSimulatedPosition: () => void;
  onRequestRealGpsAndTranslate: () => Promise<void>;
  onDisableTranslation: () => void;
}

export default function TestingToolsDrawer({
  isOpen,
  onClose,
  realPosition,
  simulatedPosition,
  translationAnchor,
  onSetSimulatedPosition,
  onClearSimulatedPosition,
  onRequestRealGpsAndTranslate,
  onDisableTranslation,
}: TestingToolsDrawerProps) {
  const [latInput, setLatInput] = useState(
    simulatedPosition ? String(simulatedPosition.latitude) : '-27.2064',
  );
  const [lonInput, setLonInput] = useState(
    simulatedPosition ? String(simulatedPosition.longitude) : '-61.1850',
  );
  const [accInput, setAccInput] = useState(
    simulatedPosition ? String(simulatedPosition.accuracy) : '10',
  );
  const [manualError, setManualError] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleApplyManual = (e: FormEvent) => {
    e.preventDefault();
    setManualError(null);
    const lat = Number(latInput.replace(',', '.'));
    const lon = Number(lonInput.replace(',', '.'));
    const acc = Number(accInput.replace(',', '.'));

    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      setManualError('Latitud inválida (debe estar entre -90 y 90).');
      return;
    }
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      setManualError('Longitud inválida (debe estar entre -180 y 180).');
      return;
    }
    if (!Number.isFinite(acc) || acc < 0) {
      setManualError('Precisión inválida (metros >= 0).');
      return;
    }

    onSetSimulatedPosition({
      latitude: lat,
      longitude: lon,
      accuracy: acc,
      label: 'Coordenada manual',
    });
    onClose();
  };

  const handleTranslateClick = async () => {
    setTranslateError(null);
    setTranslating(true);
    try {
      await onRequestRealGpsAndTranslate();
      onClose();
    } catch (err) {
      setTranslateError(
        err instanceof Error ? err.message : 'No se pudo obtener tu ubicación GPS real.',
      );
    } finally {
      setTranslating(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{ position: 'fixed', inset: 0, zIndex: 9999 }}
      className="flex items-start justify-center overflow-y-auto bg-slate-900/55 px-3 pb-6 pt-6 backdrop-blur-[1px] sm:pt-10"
    >
      <div className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-amber-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Probar sin estar en el campo</h2>
              <p className="text-xs text-slate-500">
                Ubicación simulada y traslado de lotes a tu GPS real
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar herramientas de prueba"
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Herramienta 1: Ubicación simulada */}
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <MapPin className="h-4 w-4 text-amber-600" />
                1. Ubicación simulada
              </h3>
              {simulatedPosition && (
                <button
                  type="button"
                  onClick={() => {
                    onClearSimulatedPosition();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Volver al GPS real
                </button>
              )}
            </div>

            <p className="text-xs text-slate-600">
              Elegí uno de los 5 puntos de prueba del enunciado o ingresá latitud, longitud y
              precisión manualmente.
            </p>

            {/* 5 puntos de prueba del Material */}
            <div className="space-y-1.5">
              {MATERIAL_TEST_POINTS.map((point) => {
                const isActive =
                  simulatedPosition?.latitude === point.latitude &&
                  simulatedPosition?.longitude === point.longitude &&
                  simulatedPosition?.accuracy === point.accuracy;

                return (
                  <button
                    key={point.id}
                    type="button"
                    onClick={() => {
                      setLatInput(String(point.latitude));
                      setLonInput(String(point.longitude));
                      setAccInput(String(point.accuracy));
                      onSetSimulatedPosition({
                        latitude: point.latitude,
                        longitude: point.longitude,
                        accuracy: point.accuracy,
                        label: `#${point.id} ${point.name}`,
                      });
                      onClose();
                    }}
                    className={`w-full rounded-xl border p-2.5 text-left transition active:scale-[0.99] ${
                      isActive
                        ? 'border-amber-500 bg-amber-50 ring-1 ring-amber-400'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        #{point.id} · {point.name}
                      </span>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                        ±{point.accuracy} m
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      Esperado: <span className="font-medium text-slate-800">{point.expectedResult}</span>
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                      {point.latitude}, {point.longitude}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Coordenada manual */}
            <form onSubmit={handleApplyManual} className="space-y-2.5 border-t border-slate-200 pt-3">
              <p className="text-xs font-semibold text-slate-700">Fijar coordenadas a mano</p>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Latitud</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={latInput}
                    onChange={(e) => setLatInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Longitud</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={lonInput}
                    onChange={(e) => setLonInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-500">Precisión (m)</label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={accInput}
                    onChange={(e) => setAccInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono"
                  />
                </div>
              </div>
              {manualError && <p className="text-xs text-red-600">{manualError}</p>}
              <button
                type="submit"
                className="w-full rounded-xl bg-amber-600 py-2.5 text-xs font-semibold text-white active:scale-[0.99]"
              >
                Activar ubicación simulada
              </button>
            </form>
          </section>

          {/* Herramienta 2: Trasladar los lotes a mi ubicación */}
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Compass className="h-4 w-4 text-terratio-700" />
                2. Trasladar los lotes a mi ubicación
              </h3>
            </div>
            <p className="text-xs text-slate-600">
              Mueve los 5 lotes alrededor de tu GPS real manteniendo exactamente su forma, tamaño en
              metros (incluyendo los 60 m de Callejón) y distancias entre sí para que puedas caminar
              con el celular y ver cómo cambia el lote detectado.
            </p>

            {realPosition ? (
              <p className="rounded-lg bg-white px-3 py-2 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200">
                GPS real actual: {realPosition.latitude.toFixed(5)}, {realPosition.longitude.toFixed(5)} (±
                {realPosition.accuracy} m)
              </p>
            ) : (
              <p className="rounded-lg bg-white px-3 py-2 text-xs text-slate-500 ring-1 ring-slate-200">
                Todavía no hay lectura de GPS real. Al presionar el botón se solicitará tu ubicación.
              </p>
            )}

            {translateError && <p className="text-xs text-red-600">{translateError}</p>}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleTranslateClick}
                disabled={translating}
                className="flex-1 rounded-xl bg-terratio-700 px-3 py-2.5 text-xs font-semibold text-white active:scale-[0.99] disabled:opacity-50"
              >
                {translating
                  ? 'Obteniendo GPS real...'
                  : translationAnchor
                    ? 'Re-centrar lotes en mi GPS real'
                    : 'Trasladar lotes a mi ubicación'}
              </button>

              {translationAnchor && (
                <button
                  type="button"
                  onClick={() => {
                    onDisableTranslation();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Lotes originales
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>,
    document.body,
  );
}
