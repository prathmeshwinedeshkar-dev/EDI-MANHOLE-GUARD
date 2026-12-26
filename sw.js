/**
 * ManholeGuard™ v2.0 — Lightweight Offline-First Service Worker
 * Caches core app shell assets for offline viewing & installable PWA support.
 * Leaves cross-origin Firebase / OpenStreetMap write/tile calls to the network.
 */

const CACHE_NAME = 'manholeguard-v2-shell-v1';
const APP_SHELL = [
  './',
  './index.html',
  './map.html',
  './contractors.html',
  './contractor.html',
  './admin.html',
  './ip-licensing.html',
  './css/styles.css',
  './manifest.json',
  './icons/icon.svg',
  './js/firebase-config.js',
  './js/data-service.js',
  './js/geo-utils.js',
  './js/media-utils.js',
  './js/scoring.js',
  './js/i18n.js',
  './js/alerts.js',
  './js/seed-data.js',
  './js/ui-common.js',
  './js/page-index.js',
  './js/page-map.js',
  './js/page-contractors.js',
  './js/page-contractor.js',
  './js/page-admin.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => null)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Only cache same-origin static shell files; skip Firebase, Nominatim, tiles
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => null);
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});
