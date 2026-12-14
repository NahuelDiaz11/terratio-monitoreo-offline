import { Field } from '@/types/domain';

function lonToTileX(lon: number, zoom: number): number {
  return Math.floor(((lon + 180) / 360) * Math.pow(2, zoom));
}

function latToTileY(lat: number, zoom: number): number {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, zoom),
  );
}

/**
 * Calcula las URLs de tiles OSM que cubren el bounding box de los lotes para zooms 13, 14 y 15
 * para precachearlos en el Service Worker mientras haya señal.
 */
export function buildTileUrlsForFields(fields: Field[]): string[] {
  if (fields.length === 0) return [];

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

  if (!Number.isFinite(minLat)) return [];

  const urls: string[] = [];
  for (const zoom of [13, 14, 15]) {
    const xMin = lonToTileX(minLon, zoom);
    const xMax = lonToTileX(maxLon, zoom);
    const yMin = latToTileY(maxLat, zoom);
    const yMax = latToTileY(minLat, zoom);

    for (let x = xMin; x <= xMax; x++) {
      for (let y = yMin; y <= yMax; y++) {
        urls.push(`https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`);
      }
    }
  }

  return urls;
}

export async function registerServiceWorker(
  onTriggerSync?: () => void,
): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });

    if (onTriggerSync) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'TRIGGER_SYNC') {
          onTriggerSync();
        }
      });
    }

    return registration;
  } catch {
    return null;
  }
}

export function requestTilePrecache(fields: Field[]): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (!navigator.onLine || fields.length === 0) return;

  const urls = buildTileUrlsForFields(fields);
  navigator.serviceWorker.ready
    .then((reg) => {
      reg.active?.postMessage({ type: 'PRECACHE_TILES', urls });
    })
    .catch(() => undefined);
}

export function registerBackgroundSyncTag(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  navigator.serviceWorker.ready
    .then((reg) => {
      const syncReg = reg as ServiceWorkerRegistration & {
        sync?: { register: (tag: string) => Promise<void> };
      };
      return syncReg.sync?.register('monitoring-sync');
    })
    .catch(() => undefined);
}
