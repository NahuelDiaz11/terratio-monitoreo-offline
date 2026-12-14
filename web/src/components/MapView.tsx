'use client';

import { useEffect, useRef } from 'react';
import { Crosshair, Maximize2 } from 'lucide-react';
import type L from 'leaflet';
import { Field, FieldDetectionResult, GeoPosition } from '@/types/domain';

interface MapViewProps {
  fields: Field[];
  position: GeoPosition | null;
  detection: FieldDetectionResult;
  selectedFieldId: number | null;
  isTranslated: boolean;
  onFieldClick: (field: Field) => void;
}

function getCropColors(cultivo: string) {
  const normalized = cultivo.toLowerCase();
  if (normalized.includes('maíz') || normalized.includes('maiz')) {
    return { fill: '#e0b354', border: '#9c7220' };
  }
  return { fill: '#6ca886', border: '#275946' };
}

export default function MapView({
  fields,
  position,
  detection,
  selectedFieldId,
  isTranslated,
  onFieldClick,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const leafletRef = useRef<typeof L | null>(null);
  const fieldsLayerRef = useRef<L.FeatureGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const hasFitInitialBoundsRef = useRef(false);
  const lastTranslatedRef = useRef(isTranslated);
  const onFieldClickRef = useRef(onFieldClick);
  onFieldClickRef.current = onFieldClick;

  // Initialize Leaflet map once on client
  useEffect(() => {
    let cancelled = false;

    async function initMap() {
      if (!containerRef.current || mapRef.current) return;
      const leaflet = (await import('leaflet')).default;
      if (cancelled || !containerRef.current) return;

      leafletRef.current = leaflet;

      const map = leaflet.map(containerRef.current, {
        center: [-27.21, -61.18],
        zoom: 14,
        zoomControl: false,
        attributionControl: true,
      });

      leaflet
        .tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap',
        })
        .addTo(map);

      fieldsLayerRef.current = leaflet.featureGroup().addTo(map);
      userLayerRef.current = leaflet.layerGroup().addTo(map);
      mapRef.current = map;

      // Ensure proper layout after container paints
      setTimeout(() => map.invalidateSize(), 100);
    }

    initMap();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      fieldsLayerRef.current = null;
      userLayerRef.current = null;
      hasFitInitialBoundsRef.current = false;
    };
  }, []);

  // Render fields polygons whenever fields / detection / selectedFieldId change
  useEffect(() => {
    const map = mapRef.current;
    const leaflet = leafletRef.current;
    const group = fieldsLayerRef.current;
    if (!map || !leaflet || !group) return;

    group.clearLayers();

    const candidateIds = new Set(detection.candidates.map((c) => c.field.id));
    const assignedId = detection.assignedField?.id ?? null;
    const hasManualOrAutoSelection = selectedFieldId !== null;
    let selectedPolygon: L.Polygon | null = null;

    for (const field of fields) {
      const colors = getCropColors(field.cultivo);
      const isSelected = field.id === selectedFieldId;
      const isAssigned = field.id === assignedId;
      const isActiveCandidate = candidateIds.has(field.id) && !hasManualOrAutoSelection;

      const latLngs = field.geometry.coordinates.map((ring) =>
        ring.map(([lon, lat]) => [lat, lon] as [number, number]),
      );

      const polygon = leaflet.polygon(latLngs, {
        color: isSelected
          ? '#0f766e'
          : isActiveCandidate
            ? '#d97706'
            : isAssigned
              ? '#0f766e'
              : colors.border,
        weight: isSelected ? 4 : isActiveCandidate || isAssigned ? 3 : 1.75,
        dashArray: isActiveCandidate ? '6 4' : undefined,
        fillColor: colors.fill,
        fillOpacity: isSelected ? 0.58 : isActiveCandidate ? 0.44 : 0.3,
      });

      polygon.bindTooltip(
        `<div style="text-align:center;line-height:1.15;">
          <div style="font-weight:700;font-size:11px;color:${isSelected ? '#0f766e' : '#142e25'};">${isSelected ? '✓ ' : ''}${field.nombre}</div>
          <div style="font-size:10px;color:#335346;">${field.cultivo} · #${field.id}</div>
        </div>`,
        {
          permanent: true,
          direction: 'center',
          className: 'terratio-field-label',
        },
      );

      polygon.on('click', () => {
        onFieldClickRef.current(field);
      });

      polygon.addTo(group);
      if (isSelected) {
        selectedPolygon = polygon;
      }
    }

    if (selectedPolygon) {
      selectedPolygon.bringToFront();
    }

    const shouldRefit =
      fields.length > 0 &&
      (!hasFitInitialBoundsRef.current || lastTranslatedRef.current !== isTranslated);

    if (shouldRefit) {
      const bounds = group.getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [26, 26], maxZoom: 16 });
        hasFitInitialBoundsRef.current = true;
        lastTranslatedRef.current = isTranslated;
      }
    }
  }, [fields, detection, selectedFieldId, isTranslated]);

  // Render user position + GPS accuracy uncertainty circle
  useEffect(() => {
    const map = mapRef.current;
    const leaflet = leafletRef.current;
    const layer = userLayerRef.current;
    if (!map || !leaflet || !layer) return;

    layer.clearLayers();
    if (!position) return;

    const latLng: [number, number] = [position.latitude, position.longitude];
    const isWarning =
      detection.status === 'ambiguous' || detection.status === 'uncertain';
    const circleColor = position.isSimulated
      ? '#b45309'
      : isWarning
        ? '#d97706'
        : '#2563eb';

    if (position.accuracy > 0) {
      leaflet
        .circle(latLng, {
          radius: position.accuracy,
          color: circleColor,
          weight: 1.75,
          dashArray: '5 4',
          fillColor: circleColor,
          fillOpacity: 0.14,
          interactive: false,
        })
        .addTo(layer);
    }

    leaflet
      .circleMarker(latLng, {
        radius: 7,
        color: '#ffffff',
        weight: 2.5,
        fillColor: position.isSimulated ? '#d97706' : '#2563eb',
        fillOpacity: 1,
        interactive: false,
      })
      .addTo(layer);
  }, [position, detection.status]);

  const handleFitFields = () => {
    const map = mapRef.current;
    const group = fieldsLayerRef.current;
    if (!map || !group) return;
    const bounds = group.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [26, 26], maxZoom: 16 });
    }
  };

  const handleCenterUser = () => {
    const map = mapRef.current;
    if (!map || !position) return;
    map.setView([position.latitude, position.longitude], Math.max(map.getZoom(), 15), {
      animate: true,
    });
  };

  return (
    <div className="relative h-[44vh] min-h-[280px] max-h-[420px] w-full overflow-hidden bg-[#edf2ee]">
      <div ref={containerRef} className="h-full w-full z-0" />

      {/* Map legend */}
      <div className="pointer-events-none absolute bottom-2 left-2 z-[400] flex items-center gap-2 rounded-lg bg-white/90 px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-sm backdrop-blur-sm">
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm border border-[#275946] bg-[#6ca886]/70" />
          Soja
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm border border-[#9c7220] bg-[#e0b354]/70" />
          Maíz
        </span>
        <span className="text-slate-400">· Tocá un lote para ver historial</span>
      </div>

      {/* Floating action buttons */}
      <div className="absolute right-2.5 top-2.5 z-[400] flex flex-col gap-2">
        <button
          type="button"
          onClick={handleFitFields}
          title="Ver todos los lotes"
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/95 text-slate-700 shadow-md ring-1 ring-slate-200 active:scale-95"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleCenterUser}
          disabled={!position}
          title="Centrar en ubicación actual"
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/95 text-slate-700 shadow-md ring-1 ring-slate-200 active:scale-95 disabled:opacity-40"
        >
          <Crosshair className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
