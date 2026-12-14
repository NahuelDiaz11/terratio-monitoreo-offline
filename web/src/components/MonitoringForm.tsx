'use client';

import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { Camera, Check, Minus, Plus, Trash2 } from 'lucide-react';
import {
  Field,
  FieldDetectionResult,
  GeoPosition,
  PEST_OPTIONS,
  PestType,
} from '@/types/domain';

interface MonitoringFormProps {
  fields: Field[];
  detection: FieldDetectionResult;
  position: GeoPosition | null;
  selectedFieldId: number | null;
  onSelectFieldId: (fieldId: number | null) => void;
  onSubmit: (data: {
    fieldId: number;
    fieldName: string;
    pest: PestType;
    count: number;
    observation?: string;
    photoFile?: File | null;
    position?: GeoPosition | null;
  }) => Promise<void>;
}

export default function MonitoringForm({
  fields,
  detection,
  position,
  selectedFieldId,
  onSelectFieldId,
  onSubmit,
}: MonitoringFormProps) {
  const [pest, setPest] = useState<PestType>('Chinche');
  const [count, setCount] = useState<number>(0);
  const [observation, setObservation] = useState<string>('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl);
      }
    };
  }, [photoPreviewUrl]);

  const handlePhotoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    setPhotoFile(file);
    setPhotoPreviewUrl(file ? URL.createObjectURL(file) : null);
  };

  const handleRemovePhoto = () => {
    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    setPhotoFile(null);
    setPhotoPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const clampCount = (val: number) => Math.max(0, Math.min(50, Math.round(val)));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSavedFeedback(null);

    if (!selectedFieldId) {
      setFormError('Seleccioná un lote antes de guardar el monitoreo.');
      return;
    }

    const field = fields.find((f) => f.id === selectedFieldId);
    if (!field) {
      setFormError('El lote seleccionado ya no está disponible.');
      return;
    }

    if (!Number.isInteger(count) || count < 0 || count > 50) {
      setFormError('El conteo debe ser un número entero entre 0 y 50.');
      return;
    }

    setIsSaving(true);
    try {
      await onSubmit({
        fieldId: field.id,
        fieldName: field.nombre,
        pest,
        count,
        observation: observation.trim() || undefined,
        photoFile,
        position,
      });

      setCount(0);
      setObservation('');
      handleRemovePhoto();
      setSavedFeedback(`Monitoreo guardado en ${field.nombre} (en IndexedDB).`);
      setTimeout(() => setSavedFeedback(null), 3500);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'No se pudo guardar el monitoreo localmente.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const candidateIds = new Set(detection.candidates.map((c) => c.field.id));

  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      {/* Lote */}
      <div>
        <label htmlFor="field-select" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
          Lote
        </label>
        <select
          id="field-select"
          value={selectedFieldId ?? ''}
          onChange={(e) => onSelectFieldId(e.target.value ? Number(e.target.value) : null)}
          className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-3 text-sm font-medium text-slate-900 focus:border-terratio-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-terratio-600/20"
        >
          <option value="">— Seleccioná un lote —</option>
          {fields.map((field) => (
            <option key={field.id} value={field.id}>
              {field.nombre} ({field.cultivo})
              {detection.assignedField?.id === field.id
                ? ' · Detectado por GPS'
                : candidateIds.has(field.id)
                  ? ' · Posible según GPS'
                  : ''}
            </option>
          ))}
        </select>
        {detection.status === 'ambiguous' && !selectedFieldId && (
          <p className="mt-1 text-xs text-amber-700">
            El GPS abarca más de un lote; elegí manualmente en cuál estás parado.
          </p>
        )}
      </div>

      {/* Plaga */}
      <div>
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
          Plaga
        </span>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {PEST_OPTIONS.map((option) => {
            const active = pest === option;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setPest(option)}
                className={`rounded-xl border px-2.5 py-2.5 text-sm font-medium transition active:scale-95 ${
                  active
                    ? 'border-terratio-700 bg-terratio-700 text-white shadow-sm'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {option}
              </button>
            );
          })}
        </div>
      </div>

      {/* Conteo 0 a 50 */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor="count-input" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Conteo (0 a 50)
          </label>
          <span className="text-sm font-bold text-terratio-700">{count}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCount((c) => clampCount(c - 1))}
            disabled={count <= 0}
            aria-label="Restar 1"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-slate-50 text-slate-700 active:scale-95 disabled:opacity-40"
          >
            <Minus className="h-5 w-5" />
          </button>
          <input
            id="count-input"
            type="number"
            inputMode="numeric"
            min={0}
            max={50}
            step={1}
            value={count}
            onChange={(e) => {
              const parsed = Number(e.target.value);
              setCount(Number.isNaN(parsed) ? 0 : clampCount(parsed));
            }}
            className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50 text-center text-lg font-bold text-slate-900 focus:border-terratio-600 focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setCount((c) => clampCount(c + 1))}
            disabled={count >= 50}
            aria-label="Sumar 1"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-slate-50 text-slate-700 active:scale-95 disabled:opacity-40"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>
        <input
          type="range"
          min={0}
          max={50}
          value={count}
          onChange={(e) => setCount(clampCount(Number(e.target.value)))}
          className="mt-2 h-2 w-full cursor-pointer accent-terratio-700"
        />
      </div>

      {/* Observación */}
      <div>
        <label htmlFor="obs-input" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
          Observación (opcional)
        </label>
        <textarea
          id="obs-input"
          rows={2}
          maxLength={1000}
          value={observation}
          onChange={(e) => setObservation(e.target.value)}
          placeholder="Ej. Mayor presencia en cabecera norte..."
          className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-terratio-600 focus:bg-white focus:outline-none"
        />
      </div>

      {/* Foto con cámara */}
      <div>
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
          Foto (opcional)
        </span>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handlePhotoChange}
          className="hidden"
          id="camera-photo-input"
        />
        {photoPreviewUrl ? (
          <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
            <img
              src={photoPreviewUrl}
              alt="Vista previa del monitoreo"
              className="h-44 w-full object-cover"
            />
            <button
              type="button"
              onClick={handleRemovePhoto}
              className="absolute right-2 top-2 flex items-center gap-1 rounded-lg bg-slate-900/75 px-2.5 py-1.5 text-xs font-medium text-white backdrop-blur-sm"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Quitar
            </button>
          </div>
        ) : (
          <label
            htmlFor="camera-photo-input"
            className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700 active:bg-slate-100"
          >
            <Camera className="h-5 w-5 text-terratio-600" />
            Tomar foto con cámara
          </label>
        )}
      </div>

      {formError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
          {formError}
        </div>
      )}

      {savedFeedback && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
          <Check className="h-4 w-4 shrink-0" />
          {savedFeedback}
        </div>
      )}

      <button
        type="submit"
        disabled={isSaving || fields.length === 0}
        className="w-full rounded-xl bg-terratio-700 px-4 py-3.5 text-base font-semibold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-50"
      >
        {isSaving ? 'Guardando localmente...' : 'Guardar monitoreo'}
      </button>
    </form>
  );
}
