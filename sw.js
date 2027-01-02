const CACHE_PREFIX = 'lunar-phases-';
const CACHE_NAME = 'lunar-phases-v64';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './styles/main.css',
  './js/lunar-engine.js',
  './js/lunar-v4-fx.js',
  './js/math-render.js',
  './js/projection3d.js',
  './js/canvas-renderer.js',
  './js/charts.js',
  './js/missions.js',
  './js/app.js',
  './assets/icon.svg',
  './share/aurora-shell.css',
  './share/aurora-sidebar.js',
  './share/realworld/physics-solvers.js',
  './share/realworld/solar-system-atlas.js',
  './share/realworld/trajectory-ribbons-3d.js',
  './share/realworld/luminous-corona-kit.js',
  './share/realworld/astro-canvas-2d.js',
  './share/sim-bridge.js',
  './share/sims-catalog.js',
  './share/tooltip.js',
  './share/math-core.js',
  './share/canvas-labels.js',
  './share/sim-gamification.js',
  './share/vendor/three.module.min.js',
  './share/vendor/three.core.min.js',
  './share/vendor/d3-geo.min.js',
  './share/vendor/topojson-client.min.js',
  './share/geo/world-110m.topo.json',
  './share/realworld/cartography-engine.js',
  './share/realworld/diorama-core.js',
  './share/realworld/astro-bodies-3d.js',
  './share/fonts/kanit-500-thai.woff2',
  './share/fonts/kanit-500-latin.woff2',
  './share/fonts/kanit-600-thai.woff2',
  './share/fonts/kanit-600-latin.woff2',
  './share/fonts/kanit-700-thai.woff2',
  './share/fonts/kanit-700-latin.woff2',
  './share/fonts/sarabun-400-thai.woff2',
  './share/fonts/sarabun-400-latin.woff2',
  './share/fonts/sarabun-500-thai.woff2',
  './share/fonts/sarabun-500-latin.woff2',
  './share/fonts/sarabun-600-thai.woff2',
  './share/fonts/sarabun-600-latin.woff2',
  './share/fonts/sarabun-700-thai.woff2',
  './share/fonts/sarabun-700-latin.woff2',
];

// Non-blocking deferred warm-cache for NASA/USGS planet maps (keeps OfflineFirstLoad < 2000ms)
const DEFERRED_IMAGE_URLS = [
  './share/assets/planets/earth_day.webp',
  './share/assets/planets/earth_night.webp',
  './share/assets/planets/moon_lro.webp',
];

function isCodeAsset(pathname) {
  return pathname.endsWith('/') || /\.(?:html|css|js|mjs|webmanifest)$/i.test(pathname);
}

function isCacheable(res) {
  return Boolean(res && res.status === 200 && (res.type === 'basic' || res.type === 'cors'));
}

function matchCurrentCache(req, opts) {
  return caches.open(CACHE_NAME).then((c) => c.match(req, opts));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        PRECACHE_URLS.map(async (u) => {
          const req = isCodeAsset(u) ? new Request(u, { cache: 'no-cache' }) : u;
          const res = await fetch(req);
          if (!isCacheable(res)) throw new Error(`Failed to precache ${u}: ${res ? res.status : 'no response'}`);
          await cache.put(u, res);
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    ).then(() => self.clients.claim())
      .then(() => {
        setTimeout(() => {
          caches.open(CACHE_NAME).then((cache) => {
            Promise.allSettled(
              DEFERRED_IMAGE_URLS.map((u) =>
                cache.match(u, { ignoreSearch: true }).then((hit) =>
                  hit ? null : fetch(u).then((res) => (isCacheable(res) ? cache.put(u, res) : null)).catch(() => null)
                )
              )
            );
          }).catch(() => {});
        }, 3500);
      })
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (isCacheable(res)) {
            const copy = res.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy)).catch(() => {})
            );
          }
          return res;
        })
        .catch(() =>
          matchCurrentCache(req, { ignoreSearch: true })
            .then((cached) => cached || matchCurrentCache('./index.html', { ignoreSearch: true }))
            .then((cached) => cached || Response.error())
        )
    );
    return;
  }

  if (isCodeAsset(url.pathname)) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (isCacheable(res)) {
            const copy = res.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, copy)).catch(() => {})
            );
          }
          return res;
        })
        .catch(() => matchCurrentCache(req, { ignoreSearch: true }).then((c) => c || Response.error()))
    );
    return;
  }

  event.respondWith(
    matchCurrentCache(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (isCacheable(res)) {
          const copy = res.clone();
          event.waitUntil(
            caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, copy)).catch(() => {})
          );
        }
        return res;
      }).catch(() => Response.error());
    })
  );
});
