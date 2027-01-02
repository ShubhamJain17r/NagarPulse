const CACHE_NAME = 'nagarpulse-pwa-v2';
const PRECACHE_URLS = [
  '/report',
  '/manifest.webmanifest',
  '/icons/icon-192.svg',
  '/icons/icon-512.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            cache.add(new Request(url, { cache: 'reload' }))
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('nagarpulse-pwa-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isImmutableResponse(response) {
  return (response.headers.get('cache-control') || '').toLowerCase().includes('immutable');
}

function isCacheableAssetPath(pathname) {
  return (
    pathname.startsWith('/_next/static/') ||
    pathname.startsWith('/icons/') ||
    pathname === '/manifest.webmanifest'
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // Strictly network-only for all API routes and auth state
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  // Cache-first for immutable production chunks, manifest, and icons;
  // skip caching non-immutable /_next/static/ responses (e.g. next dev chunks)
  if (isCacheableAssetPath(url.pathname)) {
    const isNextStatic = url.pathname.startsWith('/_next/static/');
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached && (!isNextStatic || isImmutableResponse(cached))) {
          return cached;
        }
        return fetch(request).then((response) => {
          if (
            response &&
            response.status === 200 &&
            response.type === 'basic' &&
            (!isNextStatic || isImmutableResponse(response))
          ) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  // Network-first with offline cache fallback for /report and its navigations
  if (url.pathname === '/report' || request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200 && url.pathname === '/report') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/report', copy));
          }
          return response;
        })
        .catch(async () => {
          const exact = await caches.match(request);
          if (exact) return exact;
          const reportPage = await caches.match('/report');
          if (reportPage) return reportPage;
          return new Response(
            '<!doctype html><html lang="hi"><meta charset="utf-8"><title>NagarPulse UP Offline</title><body style="font-family:sans-serif;padding:2rem"><h1>ऑफ़लाइन मोड / Offline</h1><p>इंटरनेट उपलब्ध होने पर /report दोबारा खोलें।</p></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        })
    );
  }
});
