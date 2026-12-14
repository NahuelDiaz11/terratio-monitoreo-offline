const APP_CACHE = 'terratio-shell-v7';
const STATIC_CACHE = 'terratio-static-v7';
const TILE_CACHE = 'terratio-tiles-v7';

const PRECACHE_URLS = [
  '/',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

// Clean fallback SVG tile when offline and a tile has never been cached
const OFFLINE_TILE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <rect width="256" height="256" fill="#edf2ee"/>
  <path d="M 256 0 L 0 0 0 256" fill="none" stroke="#d9e3dc" stroke-width="1"/>
  <path d="M 128 0 L 128 256 M 0 128 L 256 128" fill="none" stroke="#e4ece6" stroke-width="1" stroke-dasharray="4 4"/>
</svg>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  const validCaches = new Set([APP_CACHE, STATIC_CACHE, TILE_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !validCaches.has(k)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

function isTileRequest(url) {
  return (
    url.hostname.includes('tile.openstreetmap.org') ||
    url.hostname.includes('basemaps.cartocdn.com') ||
    url.hostname.includes('arcgisonline.com')
  );
}

function isNextStaticAsset(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/_next/static/') ||
      url.pathname.startsWith('/icons/') ||
      url.pathname === '/manifest.webmanifest')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never intercept non-GET requests (POST /monitoring-records is managed by IndexedDB SyncManager)
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);

  // 1. Map tiles: Cache-First with offline grid SVG fallback so map always renders cleanly
  if (isTileRequest(url)) {
    event.respondWith(
      caches.open(TILE_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) {
          return cached;
        }
        try {
          const response = await fetch(request);
          if (response.ok || response.type === 'opaque') {
            cache.put(request, response.clone()).catch(() => undefined);
          }
          return response;
        } catch {
          return new Response(OFFLINE_TILE_SVG, {
            status: 200,
            headers: { 'Content-Type': 'image/svg+xml' },
          });
        }
      }),
    );
    return;
  }

  // 2. Immutable Next.js static bundles & icons: Cache-First
  if (isNextStaticAsset(url)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) {
          return cached;
        }
        const response = await fetch(request);
        if (response.ok) {
          cache.put(request, response.clone()).catch(() => undefined);
        }
        return response;
      }),
    );
    return;
  }

  // 3. App navigation (HTML shell): Network-First with fast fallback to cached '/'
  if (
    request.mode === 'navigate' &&
    url.origin === self.location.origin &&
    !url.pathname.startsWith('/api-proxy/')
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(APP_CACHE);
        try {
          const networkResponse = await fetch(request);
          if (networkResponse.ok) {
            cache.put('/', networkResponse.clone()).catch(() => undefined);
          }
          return networkResponse;
        } catch {
          const cached = (await cache.match(request)) || (await cache.match('/'));
          if (cached) {
            return cached;
          }
          return new Response('Sin conexión y sin caché previo.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }
      })(),
    );
    return;
  }
});

// Proactive map tile precaching triggered by the app when fields are downloaded online
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'PRECACHE_TILES' && Array.isArray(data.urls)) {
    event.waitUntil(
      caches.open(TILE_CACHE).then(async (cache) => {
        const urls = data.urls.slice(0, 60);
        for (const tileUrl of urls) {
          const existing = await cache.match(tileUrl);
          if (existing) continue;
          try {
            const response = await fetch(tileUrl, { mode: 'cors' });
            if (response.ok || response.type === 'opaque') {
              await cache.put(tileUrl, response);
            }
          } catch {
            // Ignore individual tile fetch failures while precaching
          }
        }
      }),
    );
  }
});

// Background Sync hook (supported on Android Chrome; iOS Safari falls back to foreground sync)
self.addEventListener('sync', (event) => {
  if (event.tag === 'monitoring-sync') {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        for (const client of clients) {
          client.postMessage({ type: 'TRIGGER_SYNC' });
        }
      }),
    );
  }
});
