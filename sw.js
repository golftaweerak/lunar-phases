const CACHE_PREFIX = 'lunar-phases-';
const CACHE_NAME = 'lunar-phases-v13';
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
  './share/sims-catalog.js'
];

function isCodeAsset(pathname) {
  return pathname.endsWith('/') || /\.(?:html|css|js|mjs|webmanifest)$/i.test(pathname);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        PRECACHE_URLS.map(async (u) => {
          const req = isCodeAsset(u) ? new Request(u, { cache: 'no-cache' }) : u;
          const res = await fetch(req);
          if (!res.ok) throw new Error(`Failed to precache ${u}: ${res.status}`);
          await cache.put(u, res);
        })
      );
      await Promise.allSettled(
        KATEX_PRECACHE.map(async (url) => {
          const res = await fetch(url, { mode: 'cors' });
          if (res.ok) await cache.put(url, res);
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
      caches.match(req, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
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
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, copy));
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }))
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
