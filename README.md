# Terratio · Monitoreo de Lotes Offline (PWA + API)

PWA offline-first para monitoreo de plagas en lotes agrícolas (Next.js + TypeScript + Leaflet + Dexie/IndexedDB) junto con su API REST (NestJS + TypeScript + Prisma + PostgreSQL).

### Demo en vivo (PWA instalable)
- **App (Vercel):** https://terratio-monitoreo-offline.vercel.app/
- Podés abrirla desde Android (Chrome → *Instalar aplicación*) o iPhone (Safari → *Compartir → Agregar a inicio*) para probarla instalada con y sin conexión.
- *Nota:* la API y PostgreSQL están deployados en el plan gratuito de Render; si lleva varios minutos sin actividad, el primer request puede demorar ~30 segundos en despertar el contenedor.

---

## 1. Cómo levantar todo en local

### Requisitos previos
- **Docker** y **Docker Compose**
- **Node.js 20+** y **npm**

### Paso 1: Levantar base de datos (PostgreSQL) y API (NestJS)

Desde la raíz del repositorio:

```bash
docker compose up --build
```

Este único comando:
1. Levanta **PostgreSQL 16** (expuesto en el puerto local `55432` por defecto para no chocar con instalaciones locales en `5432`, configurable con `POSTGRES_PORT`).
2. Construye e inicia la **API NestJS** en `http://localhost:3010`.
3. Ejecuta automáticamente las **migraciones de Prisma** (`prisma migrate deploy`) creando las tablas `fields` y `monitoring_records`.
4. Ejecuta el **seed idempotente** (`prisma/seed.ts`) que carga los 5 lotes iniciales de `data/lotes.geojson` en PostgreSQL.

> Podés verificar que la API está arriba visitando `http://localhost:3010/health` y `http://localhost:3010/fields`.

### Paso 2: Levantar la PWA (Next.js)

En otra terminal:

```bash
cd web
npm install
npm run build && npm start
```

> **¿Por qué `npm run build && npm start` en lugar de `npm run dev`?**
> En modo producción Next.js genera chunks estáticos inmutables (`/_next/static/**`) que el Service Worker cachea por completo, permitiendo cerrar la app, cortar la red (o activar Modo Avión) y volver a abrirla 100% offline. Para desarrollo rápido también funciona `npm run dev`.

La app queda disponible en `http://localhost:3000`.

### Probar e instalar desde un celular (Android / iOS)
- La PWA incluye un proxy interno (`/api-proxy/*` → `http://127.0.0.1:3010/*` en `next.config.ts`), por lo que la app, la API y las fotos comparten el mismo origen sin problemas de CORS ni contenido mixto.
- Para **instalar la PWA** y usar **GPS real + cámara** en un celular físico (Android o iPhone), el navegador exige **HTTPS**. Con un solo comando podés exponer todo el stack por HTTPS:
  ```bash
  ngrok http 3000
  ```
  Luego abrís la URL `https://...ngrok-free.app` en el celular y la instalás en pantalla de inicio (Chrome: menú → *Instalar aplicación*; iOS Safari: Compartir → *Agregar a inicio*).

### Correr tests

```bash
# Tests de detección de lote (5 puntos Material), traslado métrico y SyncManager (IndexedDB)
cd web && npm test

# Tests de idempotencia, race conditions y validaciones de la API
cd api && npm test
```

---

## 2. Cómo funciona la sincronización y por qué no duplica

### Estrategia de lotes dinámicos (offline-first)
- Los lotes **no están hardcodeados en la app**: viven en PostgreSQL (`fields`) y se sirven en `GET /fields` como `FeatureCollection` con un hash de versión.
- Al abrir la PWA, primero lee inmediatamente los lotes desde **IndexedDB** (`Dexie`) para renderizar el mapa al instante sin red.
- En paralelo, si hay conexión, consulta `GET /fields`, reemplaza atómicamente la tabla local en una transacción de IndexedDB (`replaceCachedFields`) para reflejar lotes nuevos o redibujados durante la campaña, y le solicita al Service Worker precachear los tiles de mapa del bounding box de los lotes (zooms 13 a 15).

### Guardado local y garantías de idempotencia
1. **UUID generado en el cliente**: apenas el monitoreador confirma un registro, el cliente genera un UUID v4 (`id`) y persiste el registro inmediatamente en IndexedDB con `syncStatus = 'pending'`.
2. **Clave primaria como clave de idempotencia**: en PostgreSQL, `monitoring_records.id` es `UUID PRIMARY KEY`.
   - En `POST /monitoring-records`, el servidor verifica si el `id` ya existe: si existe, retorna `200 OK` con el registro guardado sin crear duplicados ni volver a escribir la foto en disco.
   - Si dos requests idénticos llegan en paralelo (race condition), el constraint `PRIMARY KEY` de PostgreSQL rechaza el segundo con código `P2002`; el servicio lo captura, devuelve el registro ganador con `200 OK` y limpia cualquier archivo temporal.
3. **Motor de sincronización (`SyncManager`)**:
   - **Mutex en memoria**: si se disparan varios triggers a la vez (evento `online`, `visibilitychange`, Background Sync o botón manual "Sincronizar ahora"), comparten la misma promesa en curso y nunca envían en paralelo el mismo registro.
   - **Recuperación tras cierre abrupto**: si el usuario cierra la app o el SO la mata justo mientras un registro estaba en estado `syncing`, al reabrirse `recoverInterruptedSyncs()` lo devuelve a `pending` para reintentarlo con el mismo UUID.
   - **Tolerancia a cortes a mitad de camino**: la cola se procesa de forma secuencial y cada registro solo pasa a `synced` tras recibir una respuesta `2xx` confirmada. Si la red cae a mitad del envío (incluso después de que el servidor ya guardó el registro pero antes de que vuelva la respuesta HTTP), el cliente lo devuelve a `pending` y al reintentar con el mismo `id` el servidor responde `200 OK` sin duplicar.
   - **Separación de errores transitorios vs permanentes**:
     - Cortes de red / timeouts / `5xx`: vuelven a `pending` y detienen la iteración hasta que regrese la señal.
     - Errores `4xx` de validación (ej. lote inexistente o conteo fuera de rango): marcan solo ese registro como `error` con el mensaje del servidor y continúan procesando el resto de la cola para no bloquear otras cargas válidas.
4. **Fotos offline**: antes de guardarlas en IndexedDB se redimensionan y comprimen en Canvas (máx. 1280 px, JPEG calidad 0.78, pasando de ~5 MB a ~150-250 KB), se guardan como `ArrayBuffer + mimeType` y, una vez confirmada la sincronización, se libera el `ArrayBuffer` local conservando la `photoUrl` devuelta por el servidor.

---

## 3. Manejo de la precisión del GPS y bordes entre lotes

La lógica de detección (`web/src/lib/geo/field-detection.ts`) modela cada lectura GPS `(lat, lon, accuracy)` como un **círculo de incertidumbre** de radio $R = \max(\text{accuracy}, 5\text{ m})$ y proyecta los polígonos a un **plano tangente local en metros** centrado en la posición del usuario (a escala de lotes agrícolas la distorsión es menor a unos centímetros y permite geometría euclidiana exacta).

Para cada lote se calcula:
- Si el punto cae dentro del polígono (`ray-casting`, contemplando eventuales huecos interiores).
- La distancia mínima exacta en metros desde el punto hasta todos los segmentos del perímetro (`distanceToBoundaryMeters`).

### Reglas de decisión
Un lote es **candidato** si el círculo de incertidumbre interseca su polígono (`isPointInside || distanceToBoundaryMeters <= R`).

| Caso | Condición | Estado | Comportamiento en la UI |
|---|---|---|---|
| **Asignación segura** | Exactamente 1 candidato, el punto está dentro, **todo el círculo de incertidumbre cabe dentro del lote** (`distanceToBoundary >= R`) y `accuracy <= 150 m` | `confident` | Precarga el lote automáticamente en el formulario (editable). |
| **Zona ambigua** | 2 o más lotes intersecan el círculo de incertidumbre | `ambiguous` | **No asigna solo.** Muestra alerta y botones rápidos con los lotes posibles para elección consciente. |
| **Borde externo / GPS malo** | 1 candidato, pero el círculo se sale del lote o `accuracy > 150 m` | `uncertain` | **No asigna a ciegas.** Sugiere el lote candidato y pide confirmación manual. |
| **Fuera de lotes** | Ningún lote interseca el círculo | `outside` | Muestra "Fuera de todo lote" y deja el selector vacío (editable manualmente). |

### Verificación con los 5 puntos de prueba del Material
1. **Centro de La Loma 1** (`-27.2064, -61.1850`, `±10 m`): dentro de La Loma 1, a ~400 m del borde → **`confident` (La Loma 1)**.
2. **Borde La Loma 1 / La Loma 2** (`-27.2064, -61.1799`, `±30 m`): el círculo de 30 m cruza el borde compartido en `-61.179899` → **`ambiguous` ([La Loma 1, La Loma 2])**.
3. **Centro de Callejón** (`-27.2060, -61.1700`, `±10 m`): Callejón tiene 60 m de ancho (~30 m al borde desde el centro); el círculo de 10 m cabe entero dentro → **`confident` (Callejón)**.
4. **Centro de Callejón, GPS malo** (`-27.2060, -61.1700`, `±100 m`): La Loma 2 está a ~80 m al oeste; el círculo de 100 m alcanza ambos lotes → **`ambiguous` ([Callejón, La Loma 2])**.
5. **Entre lotes, en el camino** (`-27.2104, -61.1750`, `±10 m`): a >40 m del polígono más cercano → **`outside` (Fuera de todo lote)**.

### Herramienta "Trasladar los lotes a mi ubicación"
Para mover los 5 lotes desde Charata, Chaco (`-27.21°`) hasta la ubicación real del usuario sin deformar el ancho este-oeste al cambiar de latitud, los desplazamientos respecto al centro del bounding box original se convierten primero a **metros** usando $\cos(\text{lat}_{\text{origen}})$ y luego nuevamente a grados usando $\cos(\text{lat}_{\text{destino}})$. De esta manera Callejón conserva sus **60 metros exactos de ancho** y las distancias entre lotes se mantienen intactas en cualquier ciudad del mundo.

---

## 4. Limitaciones conocidas de PWA en iOS y cómo se abordaron

| Limitación de iOS / Safari | Cómo se resolvió en esta entrega o cómo se resolvería |
|---|---|
| **Sin Background Sync API (`sync` en SW)** | En Android Chrome se registra el tag `monitoring-sync`, pero iOS no lo soporta. Se resolvió con sincronización proactiva en primer plano: al abrir la app, al dispararse el evento `online`, al volver a foco (`visibilitychange`), inmediatamente después de guardar si hay red y con botón manual "Sincronizar ahora". |
| **Evicción de datos tras 7 días sin uso (ITP)** | Safari puede purgar IndexedDB y Cache Storage de pestañas comunes no abiertas en 7 días. Al instalarla en pantalla de inicio ("Agregar a inicio"), el contexto standalone es más persistente; en producción además se solicitaría `navigator.storage.persist()` y se mostraría un recordatorio visual si existen registros pendientes antiguos. |
| **Cuotas estrictas de IndexedDB y bugs históricos con `Blob`** | Las fotos de cámara en iPhone pesan 4–10 MB y versiones anteriores de WebKit presentaban fallos serializando `Blob` en IndexedDB. Se resolvió comprimiendo las fotos en cliente (Canvas JPEG ~150-250 KB), guardándolas como `ArrayBuffer + mimeType` y liberando los bytes locales apenas el servidor confirma la carga. |
| **Sin prompt automático de instalación (`beforeinstallprompt`)** | iOS no soporta `beforeinstallprompt`. Se incluyeron `manifest.webmanifest`, meta tags `apple-mobile-web-app-capable` y `apple-touch-icon` (180×180). Con más tiempo agregaría un mini banner instructivo detectando Safari en iOS ("Tocá Compartir → Agregar a inicio"). |
| **Requisito estricto de HTTPS para GPS y Service Worker** | En iPhone real (salvo `localhost`), `ServiceWorker`, `Geolocation` y `crypto.randomUUID` requieren HTTPS. Se agregó fallback de UUID v4 con `crypto.getRandomValues` para pruebas en LAN HTTP y se recomienda deploy/túnel HTTPS para pruebas en iPhone. |
| **Cámara nativa y presión de memoria en WebKit** | Abrir la cámara nativa en dispositivos con poca RAM puede hacer que iOS descarte la vista web al volver. Una mejora productiva sería persistir el borrador del formulario en `sessionStorage` antes de abrir el selector de archivo. |
| **Sin seguimiento GPS en segundo plano** | iOS suspende la PWA al bloquear la pantalla o cambiar de app. El `watchPosition` se reanuda automáticamente al volver a primer plano y recalcula el lote antes de cargar. |

---

## 5. Qué quedó afuera y qué haría distinto con más tiempo

### Fuera de alcance (según enunciado)
- Autenticación, usuarios y permisos.
- Almacenamiento de fotos en la nube (S3/GCS): se guardan en disco local de la API según indica el enunciado.
- Diseño visual avanzado más allá de una interfaz mobile-first limpia y usable con una mano.

### Qué haría distinto con más tiempo
1. **Mapas vectoriales offline reales (PMTiles / MBTiles + MapLibre GL)**: en esta versión el Service Worker cachea los tiles raster de OSM de los lotes (zooms 13–15) y muestra una grilla limpia offline para zonas no cacheadas. Con más tiempo usaría tiles vectoriales o paquetes PMTiles por establecimiento para tener zoom infinito offline con muy poco peso.
2. **PostGIS + sincronización incremental de lotes**: migrar la columna `geometry` a PostGIS (`GEOMETRY(Polygon, 4326)`) y exponer sincronización delta (`GET /fields?since=...`) + `ETag`/`304 Not Modified` para campañas con cientos de lotes.
3. **Edición de registros con error 4xx**: permitir corregir desde la UI un monitoreo que falló validación (por ejemplo, si un lote fue dado de baja durante la campaña mientras el usuario estaba sin señal) y reencolarlo.
4. **Tests E2E offline reales con Playwright**: automatizar el flujo completo desconectando la red (`context.setOffline(true)`), recargando la página, cargando monitoreos con foto, reconectando y verificando la fila única en PostgreSQL.
5. **Compresión de imágenes en Web Worker (`OffscreenCanvas`)**: para no bloquear el hilo principal en celulares Android de gama baja al procesar fotos de alta resolución.

---

## 6. Arquitectura del repositorio

```
├── docker-compose.yml        # PostgreSQL 16 + API NestJS (migraciones + seed automáticos)
├── data/
│   └── lotes.geojson         # 5 lotes iniciales de Charata, Chaco (se cargan en el servidor)
├── api/                      # NestJS + TypeScript + Prisma
│   ├── prisma/               # schema.prisma, migración SQL y seed idempotente
│   └── src/
│       ├── fields/           # GET /fields y GET /fields/:id/monitoring-records
│       └── monitoring/       # POST /monitoring-records (idempotente por UUID + fotos en disco)
└── web/                      # Next.js (App Router) + TypeScript + PWA + Leaflet + Dexie
    ├── public/               # manifest.webmanifest, sw.js e íconos PNG
    └── src/
        ├── lib/geo/          # Detección con círculo GPS, traslado métrico y 5 puntos Material
        ├── lib/db/           # Esquema Dexie (IndexedDB)
        ├── lib/sync/         # SyncManager con mutex, recuperación y tests unitarios
        ├── hooks/            # GPS real/simulado, lotes offline-first, cola de registros
        └── components/       # Mapa, banner detección, formulario, lista, historial y pruebas
```
