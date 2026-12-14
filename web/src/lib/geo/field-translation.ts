import { Field } from '@/types/domain';

const METERS_PER_DEGREE_LAT = 111_132.954;
const DEG_TO_RAD = Math.PI / 180;

export interface LatLon {
  latitude: number;
  longitude: number;
}

/**
 * Calcula el centro del bounding box de un conjunto de lotes.
 */
export function getFieldsCenter(fields: Field[]): LatLon {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;

  for (const field of fields) {
    for (const ring of field.geometry.coordinates) {
      for (const [lon, lat] of ring) {
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
      }
    }
  }

  if (!Number.isFinite(minLat)) {
    return { latitude: -27.2109, longitude: -61.18035 };
  }

  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLon + maxLon) / 2,
  };
}

/**
 * Traslada todos los lotes para que queden centrados alrededor de `targetCenter`,
 * preservando su forma, tamaño real en metros y distancias relativas entre lotes.
 *
 * Para evitar deformaciones este-oeste al cambiar de latitud (ej. de Charata -27.2° a
 * Buenos Aires -34.6° o cualquier otra latitud), los desplazamientos en longitud se
 * convierten primero a metros usando cos(latOrigen) y luego de vuelta a grados usando
 * cos(latDestino).
 */
export function translateFieldsToLocation(fields: Field[], targetCenter: LatLon): Field[] {
  if (fields.length === 0) return [];

  const originCenter = getFieldsCenter(fields);
  const originCos = Math.cos(originCenter.latitude * DEG_TO_RAD);
  const targetCos = Math.max(0.01, Math.cos(targetCenter.latitude * DEG_TO_RAD));

  return fields.map((field) => ({
    ...field,
    geometry: {
      type: 'Polygon',
      coordinates: field.geometry.coordinates.map((ring) =>
        ring.map(([lon, lat]) => {
          const dyMeters = (lat - originCenter.latitude) * METERS_PER_DEGREE_LAT;
          const dxMeters = (lon - originCenter.longitude) * METERS_PER_DEGREE_LAT * originCos;

          const newLat = targetCenter.latitude + dyMeters / METERS_PER_DEGREE_LAT;
          const newLon = targetCenter.longitude + dxMeters / (METERS_PER_DEGREE_LAT * targetCos);

          return [Number(newLon.toFixed(6)), Number(newLat.toFixed(6))];
        }),
      ),
    },
  }));
}

/**
 * Distancia Haversine en metros entre dos coordenadas geográficas.
 */
export function haversineMeters(a: LatLon, b: LatLon): number {
  const R = 6_371_008.8;
  const dLat = (b.latitude - a.latitude) * DEG_TO_RAD;
  const dLon = (b.longitude - a.longitude) * DEG_TO_RAD;
  const lat1 = a.latitude * DEG_TO_RAD;
  const lat2 = b.latitude * DEG_TO_RAD;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return 2 * R * Math.asin(Math.sqrt(h));
}
