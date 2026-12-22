/* pev-comun.js · Pico en vivo v0.7
   Protección para usar la app sin señal, compartida por todas las páginas:
   1. Bloquea el gesto de «jalar hacia abajo para recargar» de Chrome.
   2. Pide confirmación antes de recargar o salir si hay una sesión en curso
      (cada página define window.__sesionActiva = () => true/false).
   3. Pide al navegador que no borre los datos de la app cuando falte espacio.
   4. Muestra el indicador «Sin señal: lista / NO lista» en la barra de arriba.
   5. Registra el service worker que guarda la app en el teléfono. */
'use strict';
(() => {
  const css = document.createElement('style');
  css.textContent = 'html,body{overscroll-behavior-y:contain}';
  (document.head || document.documentElement).appendChild(css);

  window.addEventListener('beforeunload', e => {
    let activa = false;
    try { activa = typeof window.__sesionActiva === 'function' && !!window.__sesionActiva(); } catch (x) {}
    if (activa) { e.preventDefault(); e.returnValue = ''; return ''; }
  });

  const web = /^https?:$/.test(location.protocol);
  const NECESARIOS = ['./', 'index.html', 'resoli.html', 'evento.html', 'lib-h10.js', 'lib-gps.js', 'lib-pev.js', 'pev-comun.js'];
  let persist = null, lista = null;

  if (web && navigator.storage && navigator.storage.persist) {
    navigator.storage.persisted()
      .then(p => p || navigator.storage.persist())
      .then(p => { persist = !!p; pintar(); })
      .catch(() => {});
  }

  async function revisar() {
    if (!web || !('serviceWorker' in navigator) || !window.caches) { lista = null; pintar(); return lista; }
    try {
      const ctrl = !!navigator.serviceWorker.controller, faltan = [];
      for (const u of NECESARIOS) {
        if (!(await caches.match(new URL(u, location.href).href, {ignoreSearch: true}))) faltan.push(u);
      }
      lista = {ctrl, faltan};
    } catch (e) { lista = {ctrl: false, faltan: ['?'], error: e.message}; }
    pintar(); return lista;
  }
  function ok() { return !!(lista && lista.ctrl && lista.faltan && !lista.faltan.length); }
  function pintar() {
    const h = document.querySelector('#chips'); if (!h) return;
    let c = document.querySelector('#cOff');
    if (!c) { c = document.createElement('span'); c.id = 'cOff'; c.className = 'chip'; h.appendChild(c); }
    if (!web) { c.className = 'chip'; c.textContent = 'Sin señal: —'; return; }
    if (lista == null) { c.className = 'chip'; c.textContent = 'Sin señal: …'; return; }
    if (ok()) {
      c.className = 'chip ok';
      c.textContent = 'Sin señal: lista' + (persist === false ? ' · datos sin proteger' : '');
    } else {
      c.className = 'chip mal';
      c.textContent = 'Sin señal: NO lista';
    }
    c.title = ok() ? 'La app está guardada en el teléfono.' : 'Abre la app con internet y espera unos segundos; si sigue así, ábrela otra vez.';
  }
  window.__offline = { revisar, get estado() { return {lista, persist, ok: ok()}; } };

  if (web && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(e => console.warn('sw: ' + e.message));
    navigator.serviceWorker.ready.then(() => setTimeout(revisar, 300)).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => revisar());
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { pintar(); revisar(); });
  else { pintar(); revisar(); }
  setInterval(revisar, 60000);
})();
