import { Field, FieldCandidate, FieldDetectionResult } from '@/types/domain';

const EARTH_RADIUS_METERS = 6_371_008.8;
const DEG_TO_RAD = Math.PI / 180;

/**
 * Umbral máximo de precisión GPS aceptado para asignar un lote automáticamente.
 * Con precisiones mayores a 150 m la incertidumbre del dispositivo es demasiado alta
 * para confiar sin confirmación manual del monitoreador.
 */
export const MAX_AUTO_ASSIGN_ACCURACY_METERS = 150;

/**
 * Margen mínimo de seguridad en metros cuando el GPS reporta una precisión irrealmente baja (ej. 0-3 m).
 */
export const MIN_SAFETY_RADIUS_METERS = 5;

interface Point2D {
  x: number;
  y: number;
}

/**
 * Proyecta (lon, lat) al plano tangente local en metros centrado en (originLat, originLon).
 * A escalas de lotes agrícolas (< 10 km), el error respecto a la elipsoide es menor a unos pocos centímetros.
 */
function projectToLocalMeters(
  lon: number,
  lat: number,
  originLat: number,
  originLon: number,
): Point2D {
  const cosLat = Math.cos(originLat * DEG_TO_RAD);
  const x = (lon - originLon) * DEG_TO_RAD * EARTH_RADIUS_METERS * cosLat;
  const y = (lat - originLat) * DEG_TO_RAD * EARTH_RADIUS_METERS;
  return { x, y };
}

/**
 * Ray-casting estándar para verificar si el origen (0, 0) está dentro de un anillo poligonal 2D.
 */
function isOriginInsideRing(ring: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const yi = ring[i].y;
    const xj = ring[j].x;
    const yj = ring[j].y;

    const intersects = yi > 0 !== yj > 0 && 0 < ((xj - xi) * (0 - yi)) / (yj - yi) + xi;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Distancia mínima del origen (0, 0) al segmento AB en 2D.
 */
function distanceOriginToSegment(a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;

  if (lenSq === 0) {
    return Math.hypot(a.x, a.y);
  }

  // Parámetro t de la proyección del origen sobre AB, acotado a [0, 1]
  const t = Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / lenSq));
  const closestX = a.x + t * dx;
  const closestY = a.y + t * dy;
  return Math.hypot(closestX, closestY);
}

/**
 * Distancia mínima del origen (0, 0) al borde de un anillo poligonal 2D.
 */
function distanceOriginToRingBoundary(ring: Point2D[]): number {
  let minDistance = Infinity;
  for (let i = 0; i < ring.length - 1; i++) {
    const dist = distanceOriginToSegment(ring[i], ring[i + 1]);
    if (dist < minDistance) {
      minDistance = dist;
    }
  }
  // Si el último punto no repite el primero, cerrar el polígono
  if (ring.length >= 2) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first.x !== last.x || first.y !== last.y) {
      const dist = distanceOriginToSegment(last, first);
      if (dist < minDistance) {
        minDistance = dist;
      }
    }
  }
  return minDistance;
}

function evaluateField(field: Field, latitude: number, longitude: number): FieldCandidate {
  const rings = field.geometry.coordinates;
  if (!rings || rings.length === 0 || rings[0].length < 3) {
    return {
      field,
      isPointInside: false,
      distanceToBoundaryMeters: Infinity,
      distanceToFieldMeters: Infinity,
    };
  }

  const projectedRings = rings.map((ring) =>
    ring.map(([lon, lat]) => projectToLocalMeters(lon, lat, latitude, longitude)),
  );

  // Anillo exterior + eventuales huecos interiores (GeoJSON Polygon spec)
  const insideOuter = isOriginInsideRing(projectedRings[0]);
  const insideHole = projectedRings.slice(1).some((hole) => isOriginInsideRing(hole));
  const isPointInside = insideOuter && !insideHole;

  let distanceToBoundaryMeters = Infinity;
  for (const ring of projectedRings) {
    const dist = distanceOriginToRingBoundary(ring);
    if (dist < distanceToBoundaryMeters) {
      distanceToBoundaryMeters = dist;
    }
  }

  return {
    field,
    isPointInside,
    distanceToBoundaryMeters,
    distanceToFieldMeters: isPointInside ? 0 : distanceToBoundaryMeters,
  };
}

/**
 * Detecta en qué lote está parado el usuario teniendo en cuenta el círculo de incertidumbre del GPS.
 *
 * Reglas:
 * 1. El círculo de incertidumbre tiene radio R = max(accuracy, MIN_SAFETY_RADIUS_METERS).
 * 2. Un lote es "posible" (candidato) si el círculo de incertidumbre interseca su polígono
 *    (el punto cae dentro del lote o a una distancia <= R de su borde).
 * 3. Si 0 lotes intersecan el círculo -> 'outside' (fuera de todo lote).
 * 4. Si 2 o más lotes intersecan el círculo -> 'ambiguous' (no asigna automáticamente; muestra candidatos).
 * 5. Si exactamente 1 lote interseca el círculo:
 *    - Se asigna automáticamente ('confident') SOLO si:
 *      a) el punto está dentro del lote,
 *      b) todo el círculo de incertidumbre cabe dentro del lote (distanceToBoundary >= R), y
 *      c) la precisión del GPS no supera MAX_AUTO_ASSIGN_ACCURACY_METERS.
 *    - En caso contrario (cerca del borde externo o GPS muy impreciso) -> 'uncertain'
 *      (sugiere el lote para confirmación manual, sin asignar a ciegas).
 */
export function detectField(
  position: { latitude: number; longitude: number; accuracy: number } | null,
  fields: Field[],
): FieldDetectionResult {
  if (!position) {
    return {
      status: 'no-location',
      assignedField: null,
      candidates: [],
      reason: 'Esperando señal GPS o ubicación simulada.',
      effectiveAccuracyMeters: 0,
    };
  }

  const safeAccuracy = Math.max(0, Number.isFinite(position.accuracy) ? position.accuracy : 0);
  const effectiveRadius = Math.max(safeAccuracy, MIN_SAFETY_RADIUS_METERS);

  const evaluations = fields.map((field) =>
    evaluateField(field, position.latitude, position.longitude),
  );

  // Lotes alcanzados por el círculo de precisión GPS
  const candidates = evaluations
    .filter((item) => item.isPointInside || item.distanceToFieldMeters <= effectiveRadius)
    .sort((a, b) => {
      if (a.isPointInside !== b.isPointInside) {
        return a.isPointInside ? -1 : 1;
      }
      return a.distanceToFieldMeters - b.distanceToFieldMeters;
    });

  if (candidates.length === 0) {
    return {
      status: 'outside',
      assignedField: null,
      candidates: [],
      reason: `Fuera de todo lote (precisión ±${Math.round(safeAccuracy)} m).`,
      effectiveAccuracyMeters: effectiveRadius,
    };
  }

  if (candidates.length >= 2) {
    const names = candidates.map((c) => c.field.nombre).join(' y ');
    return {
      status: 'ambiguous',
      assignedField: null,
      candidates,
      reason: `Ubicación ambigua (±${Math.round(safeAccuracy)} m): el rango GPS alcanza a ${names}. Elegí el lote manualmente.`,
      effectiveAccuracyMeters: effectiveRadius,
    };
  }

  // Exactamente 1 candidato
  const [onlyCandidate] = candidates;

  if (safeAccuracy > MAX_AUTO_ASSIGN_ACCURACY_METERS) {
    return {
      status: 'uncertain',
      assignedField: null,
      candidates,
      reason: `Precisión GPS muy baja (±${Math.round(safeAccuracy)} m). Confirmá si estás en ${onlyCandidate.field.nombre}.`,
      effectiveAccuracyMeters: effectiveRadius,
    };
  }

  if (!onlyCandidate.isPointInside) {
    return {
      status: 'uncertain',
      assignedField: null,
      candidates,
      reason: `Cerca del borde de ${onlyCandidate.field.nombre} (a ${Math.round(onlyCandidate.distanceToFieldMeters)} m, GPS ±${Math.round(safeAccuracy)} m). Confirmá el lote.`,
      effectiveAccuracyMeters: effectiveRadius,
    };
  }

  if (onlyCandidate.distanceToBoundaryMeters < effectiveRadius) {
    return {
      status: 'uncertain',
      assignedField: null,
      candidates,
      reason: `Cerca del límite de ${onlyCandidate.field.nombre} (${Math.round(onlyCandidate.distanceToBoundaryMeters)} m al borde, GPS ±${Math.round(safeAccuracy)} m). Confirmá el lote.`,
      effectiveAccuracyMeters: effectiveRadius,
    };
  }

  return {
    status: 'confident',
    assignedField: onlyCandidate.field,
    candidates,
    reason: `En ${onlyCandidate.field.nombre} (${onlyCandidate.field.cultivo}) · precisión ±${Math.round(safeAccuracy)} m.`,
    effectiveAccuracyMeters: effectiveRadius,
  };
}
