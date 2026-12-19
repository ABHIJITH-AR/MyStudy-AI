const CACHE = 'msai-static-v6';
const CORE = [
  '/',
  '/index.html',
  '/login.html',
  '/register.html',
  '/forgot-password.html',
  '/reset-password.html',
  '/verify-email.html',
  '/404.html',
  '/offline.html',
  '/assets/css/app.css',
  '/assets/js/api.js',
  '/assets/js/ui.js',
  '/assets/js/layout.js',
  '/assets/icons/logo.png',
  '/favicon.png?v=2',
  '/manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.allSettled(CORE.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

const cachePut = (request, response) => {
  if (!response || !response.ok) return response;
  const copy = response.clone();
  caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
  return response;
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => cachePut(request, response))
        .catch(async () => (await caches.match(request)) || (await caches.match('/offline.html')) || Response.error())
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => cachePut(request, response))
      .catch(async () => (await caches.match(request)) || Response.error())
  );
});
