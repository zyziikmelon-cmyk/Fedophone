/* Fedophone service worker. Navigation stays network-first, with a per-page offline copy. */
const C = 'fedophone-v103-net1';
const FC = 'fedophone-fonts-v1';
const home = new URL('./', self.registration.scope).href;
const manifestPath = new URL('version.json', home).pathname;

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(caches.open(C).then(cache => cache.add(home)).catch(() => {}));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('fedophone-v') && key !== C).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || request.cache === 'no-store') return;
  if (url.pathname === manifestPath) {
    event.respondWith(fetch(request, {cache: 'no-store'}));
    return;
  }
  if (/\/fonts\/.+\.woff2$/.test(url.pathname)) {
    event.respondWith(caches.open(FC).then(async cache => {
      const stored = await cache.match(request);
      if (stored) return stored;
      const response = await fetch(request);
      if (response.ok) event.waitUntil(cache.put(request, response.clone()).catch(() => {}));
      return response;
    }));
    return;
  }

  const navigate = request.mode === 'navigate';
  if (navigate) url.search = '';
  const key = navigate ? url.href : request;
  event.respondWith((async () => {
    const cache = await caches.open(C);
    const stored = await cache.match(key);
    const controller = new AbortController();
    const timeout = navigate && stored ? setTimeout(() => controller.abort(), 5000) : null;
    try {
      const response = await fetch(request, {
        cache: navigate || /\.json$/.test(url.pathname) ? 'no-cache' : request.cache,
        signal: controller.signal
      });
      if (navigate && stored && response.status >= 500) return stored;
      if (response.ok && response.type === 'basic') {
        // With an offline copy ready, keep the deadline active through the HTML body.
        if (navigate && stored) await response.clone().arrayBuffer();
        event.waitUntil(cache.put(key, response.clone()).catch(() => {}));
      }
      return response;
    } catch (error) {
      if (stored) return stored;
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  })());
});
