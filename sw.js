const CACHE_PREFIX = 'lunar-phases-';
const CACHE_NAME = 'lunar-phases-v39';
const KATEX_CDN_PREFIX = 'https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/';
const KATEX_PRECACHE = [
  `${KATEX_CDN_PREFIX}katex.min.css`,
  `${KATEX_CDN_PREFIX}katex.min.js`
];

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './styles/main.css',
  './js/lunar-engine.js',
  './js/math-render.js',
  './js/projection3d.js',
  './js/canvas-renderer.js',
  './js/charts.js',
  './js/missions.js',
  './js/app.js',
  './assets/icon.svg',
  './assets/moon-texture.jpg',
  './share/aurora-shell.css',
  './share/aurora-sidebar.js',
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
  './share/realworld/astro-bodies-3d.js'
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
      await Promise.allSettled(
        KATEX_PRECACHE.map(async (url) => {
          const res = await fetch(url, { mode: 'cors' });
          if (isCacheable(res)) await cache.put(url, res);
        })
      );
    })
  );
  self.skipWaiting();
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
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Cache-first for KaTeX 0.19.1 CSS/JS/woff2 fonts for offline math rendering
  if (url.href.startsWith(KATEX_CDN_PREFIX)) {
    event.respondWith(
      matchCurrentCache(req, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (isCacheable(res)) {
            const copy = res.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {})
            );
          }
          return res;
        });
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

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
        .catch(() => matchCurrentCache(req, { ignoreSearch: true }))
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
      });
    })
  );
});
