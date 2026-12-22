// Band Wars: Tower Rush — Offline Service Worker (Bots mode ready)
const CACHE_VERSION = 'bandwars-v2';
const APP_SHELL_CACHE = `${CACHE_VERSION}-shell`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.ico',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-192x192.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/assets/aistudio/Gemini_Generated_Image_r9d6efr9d6efr9d6_e9b6b6c7.png',
];

// External dependencies needed for full offline Bots mode (cached opportunistically)
const EXTERNAL_PRECACHE = [
  'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js',
  'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js',
  'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/utils/SkeletonUtils.js',
  'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Barlow:wght@500;600;700&family=Black+Ops+One&display=swap',
];

const RUNTIME_CACHE_HOSTS = new Set([
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'raw.githubusercontent.com',
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shellCache = await caches.open(APP_SHELL_CACHE);
      // Cache each core asset independently so a single missing optional asset never aborts SW install
      await Promise.allSettled(
        CORE_ASSETS.map((url) => shellCache.add(new Request(url, { cache: 'reload' })))
      );

      // Warm CDN cache best-effort so Bots mode works immediately offline after first install
      const runtimeCache = await caches.open(RUNTIME_CACHE);
      await Promise.allSettled(
        EXTERNAL_PRECACHE.map(async (url) => {
          try {
            const res = await fetch(url, { mode: 'cors' });
            if (res && (res.ok || res.type === 'opaque')) {
              await runtimeCache.put(url, res);
            }
          } catch {
            // Best-effort offline warming
          }
        })
      );

      self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('bandwars-') && key !== APP_SHELL_CACHE && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Only handle http(s) requests
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Navigation requests (HTML): Network-first with cached app shell fallback for instant offline launch
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(APP_SHELL_CACHE);
        try {
          const networkRes = await fetch(request);
          if (networkRes && networkRes.ok) {
            cache.put('/index.html', networkRes.clone());
          }
          return networkRes;
        } catch {
          return (
            (await cache.match('/index.html')) ||
            (await cache.match('/')) ||
            new Response('<h1>Band Wars: Tower Rush</h1><p>Offline cache unavailable. Connect once to cache game files.</p>', {
              headers: { 'Content-Type': 'text/html; charset=utf-8' },
              status: 503,
            })
          );
        }
      })()
    );
    return;
  }

  // Same-origin assets: Stale-while-revalidate for fast loads + fresh updates
  if (url.origin === self.location.origin) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(APP_SHELL_CACHE);
        const cached = await cache.match(request, { ignoreSearch: url.pathname === '/index.html' });
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.ok) {
              cache.put(request, res.clone());
            }
            return res;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        const net = await networkPromise;
        return net || new Response('', { status: 504 });
      })()
    );
    return;
  }

  // Cross-origin game dependencies (Three.js CDN, Google Fonts, Soldier.glb): Cache-first for offline Bots mode
  if (RUNTIME_CACHE_HOSTS.has(url.hostname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(RUNTIME_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const res = await fetch(request);
          if (res && (res.ok || res.type === 'opaque')) {
            cache.put(request, res.clone());
          }
          return res;
        } catch {
          return new Response('', { status: 504 });
        }
      })()
    );
  }
});
