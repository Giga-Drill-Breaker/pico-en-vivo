/* lib-gps.js · Pico en vivo v0.4
   Distancia y ritmo desde el GPS del teléfono, sin guardar coordenadas.
   - Las coordenadas solo viven en memoria (el último punto aceptado) para medir la distancia.
   - Lo que se guarda en las sesiones es [tiempo, metros acumulados, precisión].
   - Filtros: precisión peor que 25 m, saltos de más de 8 m/s y puntos a menos de 3 m del anterior (ruido parado). */
const GPS = (() => {
  'use strict';
  const R = 6371000, rad = x => x * Math.PI / 180;
  function haversine(a, b){
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat/2)**2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon/2)**2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  /* seguidor de distancia: guarda [t, m acumulados, precisión] */
  function Seguidor(previa){   // previa: serie guardada de antes (al reanudar); la distancia sigue desde ahí
    const serie = previa ? previa.slice() : [], st = {aceptados:0, malaPrecision:0, saltos:0, quietos:0};
    let ult = null, dist = serie.length ? serie[serie.length-1][1] : 0;
    function push(t, lat, lon, acc){
      if (!(acc > 0) || acc > 25){ st.malaPrecision++; return false; }
      const p = {t, lat, lon};
      if (!ult){ ult = p; serie.push([t, Math.round(dist * 10) / 10, Math.round(acc)]); st.aceptados++; return true; }
      const d = haversine(ult, p), dt = (t - ult.t) / 1000;
      if (dt <= 0) return false;
      if (d / dt > 8){ st.saltos++; return false; }
      if (d < 3 && dt < 10){ st.quietos++; return false; }
      dist += d; ult = p; serie.push([t, Math.round(dist * 10) / 10, Math.round(acc)]); st.aceptados++; return true;
    }
    // corte(): el próximo punto no suma distancia desde el anterior (al salir de una pausa o volver de pantalla apagada)
    return {push, serie, st, corte(){ ult = null; }, get dist(){ return dist; }};
  }
  /* metros recorridos entre t0 y t1 según una serie [t, m] (interpolando) */
  function distEn(serie, t){
    if (!serie.length || t <= serie[0][0]) return serie.length ? serie[0][1] : 0;
    for (let i = 1; i < serie.length; i++) if (serie[i][0] >= t){
      const a = serie[i-1], b = serie[i], f = (t - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * f; }
    return serie[serie.length-1][1];
  }
  /* ritmo en s/km entre t0 y t1; null si hay menos de 20 m o faltan datos */
  function ritmo(serie, t0, t1){
    if (!serie.length || serie[serie.length-1][0] < t0 + (t1 - t0) * 0.5) return null;
    const d = distEn(serie, t1) - distEn(serie, t0);
    return d >= 20 ? (t1 - t0) / d : null;   // ms/m = s/km
  }
  const fmt = s => { if (s == null || !isFinite(s)) return '—'; s = Math.round(s); return Math.floor(s/60) + ':' + String(s % 60).padStart(2, '0'); };
  /* para la voz: 450 → "7 30"; 425 → "7 cero 5" */
  const voz = s => { s = Math.round(s); const m = Math.floor(s/60), x = s % 60; return m + ' ' + (x === 0 ? 'en punto' : x < 10 ? 'cero ' + x : x); };
  /* "8:30" o "8.30" → 510 s; null si no se entiende */
  const leer = txt => { const m = String(txt || '').trim().match(/^(\d{1,2})\s*[:.,]\s*(\d{1,2})$/); if (!m) return null;
    const v = (+m[1]) * 60 + (+m[2]); return +m[2] < 60 && v >= 150 && v <= 1200 ? v : null; };
  return {haversine, Seguidor, distEn, ritmo, fmt, voz, leer};
})();
if (typeof module !== 'undefined') module.exports = GPS;
