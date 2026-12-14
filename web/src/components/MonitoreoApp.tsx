'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardList,
  Compass,
  FlaskConical,
  MapPin,
  PlusCircle,
  RefreshCw,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import DetectionBanner from '@/components/DetectionBanner';
import FieldHistorySheet from '@/components/FieldHistorySheet';
import MonitoringForm from '@/components/MonitoringForm';
import RecordsList from '@/components/RecordsList';
import TestingToolsDrawer from '@/components/TestingToolsDrawer';
import { useFields } from '@/hooks/use-fields';
import { useGeolocation } from '@/hooks/use-geolocation';
import { useMonitoringRecords } from '@/hooks/use-monitoring-records';
import { useOnlineStatus } from '@/hooks/use-online-status';
import { detectField } from '@/lib/geo/field-detection';
import { registerServiceWorker } from '@/lib/pwa/register-sw';
import { Field } from '@/types/domain';

const MapView = dynamic(() => import('@/components/MapView'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[44vh] min-h-[280px] max-h-[420px] items-center justify-center bg-[#edf2ee] text-xs font-medium text-slate-500">
      Cargando mapa...
    </div>
  ),
});

type ActiveTab = 'form' | 'records';

export default function MonitoreoApp() {
  const isOnline = useOnlineStatus();
  const {
    realPosition,
    simulatedPosition,
    effectivePosition,
    gpsError,
    setSimulatedPosition,
    clearSimulatedPosition,
    requestSingleGpsFix,
  } = useGeolocation();

  const {
    activeFields,
    isLoading: fieldsLoading,
    isRefreshing: fieldsRefreshing,
    error: fieldsError,
    translationAnchor,
    refreshFields,
    enableTranslationAt,
    disableTranslation,
  } = useFields(isOnline);

  const {
    records,
    pendingCount,
    errorCount,
    isSyncing,
    createRecord,
    syncNow,
    retryRecord,
  } = useMonitoringRecords(isOnline);

  const [activeTab, setActiveTab] = useState<ActiveTab>('form');
  const [selectedFieldId, setSelectedFieldId] = useState<number | null>(null);
  const [historyField, setHistoryField] = useState<Field | null>(null);
  const [isTestToolsOpen, setIsTestToolsOpen] = useState(false);

  // Track whether user manually picked a field for the current semantic detection state
  const manualOverrideRef = useRef<{ signature: string; fieldId: number | null } | null>(null);

  // Register Service Worker once
  useEffect(() => {
    registerServiceWorker(() => {
      syncNow();
    });
  }, [syncNow]);

  const detection = useMemo(
    () => detectField(effectivePosition, activeFields),
    [effectivePosition, activeFields],
  );

  // Firma semántica de detección: en GPS real ignora micro-variaciones de coordenadas/precisión
  // mientras no cambie el estado ni los lotes detectados, evitando que el watchPosition
  // borre cada segundo una selección manual del usuario.
  const detectionSignature = useMemo(() => {
    const candidateIds = detection.candidates.map((c) => c.field.id).join(',');
    const assignedId = detection.assignedField?.id ?? '';
    const mode = translationAnchor ? 'T' : 'O';

    if (effectivePosition?.isSimulated) {
      return `S:${effectivePosition.latitude.toFixed(5)},${effectivePosition.longitude.toFixed(5)},${Math.round(effectivePosition.accuracy)}:${detection.status}:${assignedId}:${candidateIds}:${mode}`;
    }

    return `R:${detection.status}:${assignedId}:${candidateIds}:${mode}`;
  }, [detection, effectivePosition, translationAnchor]);

  const lastSignatureRef = useRef<string | null>(null);

  // Auto-preload field ONLY when detection state genuinely changes; never overwrite user's manual selection on GPS jitter
  useEffect(() => {
    if (lastSignatureRef.current === detectionSignature) {
      return;
    }
    lastSignatureRef.current = detectionSignature;

    if (manualOverrideRef.current?.signature === detectionSignature) {
      return;
    }

    if (detection.status === 'confident' && detection.assignedField) {
      setSelectedFieldId(detection.assignedField.id);
    } else if (
      detection.status === 'ambiguous' ||
      detection.status === 'uncertain' ||
      detection.status === 'outside'
    ) {
      setSelectedFieldId(null);
    }
  }, [detection, detectionSignature]);

  const handleManualFieldSelect = (fieldId: number | null) => {
    manualOverrideRef.current = { signature: detectionSignature, fieldId };
    setSelectedFieldId(fieldId);
  };

  const handleRequestRealGpsAndTranslate = async () => {
    let target = realPosition;
    if (!target) {
      target = await requestSingleGpsFix();
    }
    if (!target) {
      throw new Error(
        'No se pudo obtener tu GPS real. Verificá los permisos de ubicación del navegador.',
      );
    }
    // Al trasladar lotes a tu ubicación real, apagamos simulación para que puedas caminar con el GPS real
    if (simulatedPosition) {
      clearSimulatedPosition();
    }
    enableTranslationAt({ latitude: target.latitude, longitude: target.longitude });
  };

  const localPendingForHistoryField = useMemo(() => {
    if (!historyField) return [];
    return records.filter(
      (r) =>
        r.fieldId === historyField.id &&
        (r.syncStatus === 'pending' || r.syncStatus === 'syncing'),
    );
  }, [historyField, records]);

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col bg-[#f1f5f3] pb-6">
      {/* Top Bar */}
      <header className="sticky top-0 z-[500] flex items-center justify-between gap-2 bg-terratio-800 px-3.5 py-2.5 text-white shadow-md">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 font-bold text-emerald-200">
            T
          </div>
          <div>
            <h1 className="text-sm font-bold leading-tight">Terratio Monitoreo</h1>
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-100/80">
              {isOnline ? (
                <span className="inline-flex items-center gap-1 text-emerald-200">
                  <Wifi className="h-3 w-3" />
                  Online
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                  <WifiOff className="h-3 w-3" />
                  Offline
                </span>
              )}
              {pendingCount > 0 && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-amber-200">
                    {pendingCount} pendiente{pendingCount === 1 ? '' : 's'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {isOnline && (
            <button
              type="button"
              onClick={() => refreshFields()}
              disabled={fieldsRefreshing}
              title="Actualizar lotes desde servidor"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-emerald-100 active:scale-95"
            >
              <RefreshCw className={`h-4 w-4 ${fieldsRefreshing ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsTestToolsOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition active:scale-95 ${
              simulatedPosition || translationAnchor
                ? 'bg-amber-400 text-slate-950 shadow-sm'
                : 'bg-white/15 text-white'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Pruebas
          </button>
        </div>
      </header>

      {/* Active Testing Tools Prominent Banners */}
      {(simulatedPosition || translationAnchor) && (
        <div className="space-y-1 bg-amber-500/15 px-3 py-2 border-b border-amber-300/70">
          {simulatedPosition && (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 shadow-sm">
              <div className="flex min-w-0 items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  Ubicación simulada: {simulatedPosition.label ?? 'Manual'} (
                  {simulatedPosition.latitude.toFixed(4)}, {simulatedPosition.longitude.toFixed(4)} ·
                  ±{simulatedPosition.accuracy} m)
                </span>
              </div>
              <button
                type="button"
                onClick={clearSimulatedPosition}
                className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-slate-950/15 px-2 py-0.5 text-[11px] font-bold hover:bg-slate-950/25"
              >
                <X className="h-3 w-3" />
                Apagar
              </button>
            </div>
          )}

          {translationAnchor && (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-terratio-700 px-3 py-1.5 text-xs font-semibold text-white shadow-sm">
              <div className="flex min-w-0 items-center gap-1.5">
                <Compass className="h-3.5 w-3.5 shrink-0 text-emerald-200" />
                <span className="truncate">
                  Lotes trasladados a tu ubicación ({translationAnchor.latitude.toFixed(4)},{' '}
                  {translationAnchor.longitude.toFixed(4)})
                </span>
              </div>
              <button
                type="button"
                onClick={disableTranslation}
                className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-bold hover:bg-white/25"
              >
                <X className="h-3 w-3" />
                Originales
              </button>
            </div>
          )}
        </div>
      )}

      {/* Interactive Map */}
      <MapView
        fields={activeFields}
        position={effectivePosition}
        detection={detection}
        selectedFieldId={selectedFieldId}
        isTranslated={Boolean(translationAnchor)}
        onFieldClick={(field) => setHistoryField(field)}
      />

      {/* Main Content */}
      <main className="space-y-3 px-3 pt-3">
        {fieldsError && activeFields.length === 0 && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            {fieldsError}
          </div>
        )}

        {!fieldsLoading && activeFields.length === 0 && !fieldsError && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            No hay lotes descargados todavía. Conectate a la API una primera vez para guardar los
            lotes offline.
          </div>
        )}

        <DetectionBanner
          detection={detection}
          position={effectivePosition}
          selectedField={activeFields.find((f) => f.id === selectedFieldId) ?? null}
          gpsError={gpsError}
          onPickCandidate={(field) => {
            handleManualFieldSelect(field.id);
            setActiveTab('form');
          }}
          onClearSelection={() => {
            handleManualFieldSelect(null);
          }}
          onOpenTestTools={() => setIsTestToolsOpen(true)}
        />

        {/* Tabs: Nuevo monitoreo | Lista de cargas */}
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-200/80 p-1">
          <button
            type="button"
            onClick={() => setActiveTab('form')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold transition ${
              activeTab === 'form'
                ? 'bg-white text-terratio-800 shadow-sm'
                : 'text-slate-600'
            }`}
          >
            <PlusCircle className="h-4 w-4" />
            Nuevo monitoreo
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('records')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold transition ${
              activeTab === 'records'
                ? 'bg-white text-terratio-800 shadow-sm'
                : 'text-slate-600'
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            Cargas ({records.length})
            {pendingCount > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[11px] font-bold text-white">
                {pendingCount}
              </span>
            )}
          </button>
        </div>

        {activeTab === 'form' ? (
          <MonitoringForm
            fields={activeFields}
            detection={detection}
            position={effectivePosition}
            selectedFieldId={selectedFieldId}
            onSelectFieldId={handleManualFieldSelect}
            onSubmit={async (payload) => {
              await createRecord(payload);
            }}
          />
        ) : (
          <RecordsList
            records={records}
            isOnline={isOnline}
            isSyncing={isSyncing}
            pendingCount={pendingCount}
            errorCount={errorCount}
            onSyncNow={() => {
              syncNow(errorCount > 0);
            }}
            onRetryRecord={(id) => {
              retryRecord(id);
            }}
          />
        )}
      </main>

      {/* Modals / Sheets */}
      <FieldHistorySheet
        field={historyField}
        isOnline={isOnline}
        localPendingForField={localPendingForHistoryField}
        onClose={() => setHistoryField(null)}
        onUseFieldInForm={(field) => {
          handleManualFieldSelect(field.id);
          setActiveTab('form');
        }}
      />

      <TestingToolsDrawer
        isOpen={isTestToolsOpen}
        onClose={() => setIsTestToolsOpen(false)}
        realPosition={realPosition}
        simulatedPosition={simulatedPosition}
        translationAnchor={translationAnchor}
        onSetSimulatedPosition={setSimulatedPosition}
        onClearSimulatedPosition={clearSimulatedPosition}
        onRequestRealGpsAndTranslate={handleRequestRealGpsAndTranslate}
        onDisableTranslation={disableTranslation}
      />
    </div>
  );
}
