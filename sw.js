const CACHE = 'hiiro-shell-v2';
const previousCaches = ['melo-shell-v1', 'melo-shell-v2', 'melo-shell-v3'];
const FILES = [
  './index.html', './styles.css', './app.js', './widget.js', './appearance.js', './particles.js', './local-eq.js', './favicon.ico', './config.js', './manifest.webmanifest',
  './assets/icon-180.png', './assets/icon-192.png', './assets/icon-512.png'
];
const shell = new Set(FILES.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => previousCaches.includes(key) || (key.startsWith('hiiro-shell-') && key !== CACHE))
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.open(CACHE)).match('./index.html')));
    return;
  }
  if (!shell.has(request.url)) return;
  event.respondWith(fetch(request).catch(async () => (await caches.open(CACHE)).match(request)));
});
