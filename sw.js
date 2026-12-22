// Pico en vivo: guarda la app en el teléfono para abrirla sin señal.
const CACHE = 'pev-0.7-1';
const ARCH = ["./", "index.html", "resoli.html", "escaleras.html", "rampa.html", "trote.html", "salida.html", "caminadora.html", "evento.html", "sensores.html", "lib-h10.js", "lib-gps.js", "lib-pev.js", "pev-comun.js", "manifest.webmanifest", "icono-192.png", "icono-512.png"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCH.map(u => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// Primero lo guardado; si no está, la red; si no hay red y es una página, abre la app guardada en vez de dar error.
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const h = await caches.match(r, {ignoreSearch: true}); if (h) return h;
    try { return await fetch(r); }
    catch (err) {
      if (r.mode === 'navigate') { const alt = (await caches.match('index.html')) || (await caches.match('./')); if (alt) return alt; }
      throw err;
    }
  })());
});
