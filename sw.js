/* Nahar Enterprise - Service Worker
   ------------------------------------------------------------------
   Update policy:
   - Page navigations (the HTML shell) use NETWORK-FIRST, so a new
     version pushed to GitHub is picked up on the next load instead of
     being masked by an old cached copy.
   - Static assets (icons, manifest) use stale-while-revalidate.
   - Offline still works: if the network fails we fall back to cache.
   ------------------------------------------------------------------ */

const VERSION = 'v12';
const CACHE = 'nahar-erp-' + VERSION;
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './favicon-64.png'
];

/* ---------- install: pre-cache, tolerate individual 404s ---------- */
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all(ASSETS.map(async url => {
      try {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (res && res.ok) await c.put(url, res);
      } catch (err) { /* ignore: keep installing with what we have */ }
    }));
    await self.skipWaiting();
  })());
});

/* ---------- activate: drop every older cache ---------- */
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

/* ---------- allow the page to force an update ---------- */
self.addEventListener('message', e => {
  if (e.data === 'SKIP_WAITING' || (e.data && e.data.type === 'SKIP_WAITING')) {
    self.skipWaiting();
  }
});

/* ---------- helpers ---------- */
function isNavigation(req) {
  return req.mode === 'navigate' ||
    (req.method === 'GET' && (req.headers.get('accept') || '').includes('text/html'));
}

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(req, { cache: 'no-store' });
    if (fresh && fresh.status === 200 && fresh.type === 'basic') {
      cache.put(req, fresh.clone());
    }
    return fresh;
  } catch (err) {
    const cached = (await cache.match(req)) ||
      (await cache.match('./index.html')) ||
      (await cache.match('./'));
    if (cached) return cached;
    throw err;
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(req);
  const network = fetch(req).then(res => {
    if (res && res.status === 200 && res.type === 'basic') cache.put(req, res.clone());
    return res;
  }).catch(() => null);
  return cached || network || Response.error();
}

/* ---------- fetch router ---------- */
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // let cross-origin pass through

  if (isNavigation(req)) {
    e.respondWith(networkFirst(req));
    return;
  }

  e.respondWith(staleWhileRevalidate(req));
});
