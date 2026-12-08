// Pico en vivo: guarda la app en el teléfono para abrirla sin señal.
const CACHE = 'pev-0.3-1';
const ARCH = ["./", "index.html", "escaleras.html", "rampa.html", "sensores.html", "lib-h10.js", "manifest.webmanifest", "icono-192.png", "icono-512.png"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCH)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.match(r, {ignoreSearch: true}).then(h => h || fetch(r)));
});
