/* lib-pev.js · Pico en vivo v0.7 · núcleo compartido por todas las páginas
   - Ajustes globales (voz), zonas compartidas (la rampa fija el techo de todas las páginas)
   - Registro común de sesiones (lo que FORJA leerá en febrero)
   - Rutas del Pico (Tetero, Express 36 y 46 km), modelo personal y predicción por punto
   - Importar GPX/TCX (Garmin, Polar) y sacar muestras de subida, bajada y llano
   Nada aquí guarda coordenadas: de un GPX solo quedan distancias, desniveles, tiempos y pulso. */
const PEV = (() => {
  'use strict';
  const K = {reg:'pev_registro_v1', zonas:'pev_zonas_v1', glob:'pev_global_v1', ev:'pev_eventos_v1', mod:'pev_modelo_v1', maq:'pev_maquinas_v1'};
  const ls = (typeof localStorage !== 'undefined') ? localStorage : null;
  function leer(k, d){ try { const v = JSON.parse(ls.getItem(k) || 'null'); return v == null ? d : v; } catch(e) { return d; } }
  function escribir(k, v){ try { ls.setItem(k, JSON.stringify(v)); return true; } catch(e) { return false; } }

  /* ===== ajustes globales y zonas ===== */
  const GLOB_DEF = {voz:true};
  const glob = () => Object.assign({}, GLOB_DEF, leer(K.glob, {}));
  const setGlob = p => escribir(K.glob, Object.assign(glob(), p));
  const ZONAS_DEF = {techo:148, vt1:null, vt2:null, fuente:'manual', fecha:null, offBici:7};
  const zonas = () => Object.assign({}, ZONAS_DEF, leer(K.zonas, {}));
  const setZonas = p => escribir(K.zonas, Object.assign(zonas(), p));

  /* ===== registro común =====
     {id, app, tipo, modalidad, nombre, ini, fin, min, km, up, dn, kmE, fc, latidos, sobreTecho, temp,
      lugar, modo, muestras:{sub:[{kmE,min,fc,peso}], baj:[{F,dn,peso}], llano:[{p,fc}]}, fuente, extra} */
  const registro = () => leer(K.reg, []);
  function agregar(e){
    if (!e || !e.id) return false;
    const R = registro().filter(x => x.id !== e.id); R.push(e); R.sort((a, b) => (a.ini || 0) - (b.ini || 0));
    return escribir(K.reg, R);
  }
  function importarRegistro(lista){ let n = 0; const R = registro(), ids = new Set(R.map(x => x.id));
    (lista || []).forEach(e => { if (e && e.id && !ids.has(e.id)) { R.push(e); ids.add(e.id); n++; } });
    R.sort((a, b) => (a.ini || 0) - (b.ini || 0)); escribir(K.reg, R); return n; }

  /* ===== rutas ===== punto: [nombre, km acumulado, D+ acumulado, D− acumulado, altura] (La Ciénaga → Cima → Tetero, tramos2) */
  const PTS = [['La Ciénaga',0,0,0,1123],['Los Tablones',4.13,245,79,1289],['La Cotorra',7.54,706,88,1741],['La Laguna',9.33,965,96,1992],
    ['El Cruce',9.95,1095,96,2122],['Arrepentimiento',11.36,1403,96,2430],['Agüita Fría',13.32,1699,136,2686],['La Compartición',17.79,1848,493,2478],
    ['Valle de Lilís',21.18,2370,522,2971],['Cima',22.08,2502,522,3103],['La Compartición (R)',26.40,2538,1181,2480],['Agüita Fría (R)',30.81,2925,1363,2685],
    ['Arrepentimiento (R)',33.24,2968,1651,2440],['El Cruce (R)',34.59,2974,1961,2136],['Valle del Tetero',41.32,3011,2625,1509]];
  function tramo(i, j){ const a = PTS[i], b = PTS[j]; return {de:a[0], a:b[0], km:+(b[1]-a[1]).toFixed(2), up:b[2]-a[2], dn:b[3]-a[3], alt:(a[4]+b[4])/2}; }
  const inv = (t, nombre) => ({de:t.a, a:nombre, km:t.km, up:t.dn, dn:t.up, alt:t.alt});
  const ida = (n) => { const s = []; for (let i = 0; i < n; i++) s.push(tramo(i, i+1)); return s; };
  // regreso desde El Cruce a La Ciénaga: los tramos de ida, al revés
  const bajarACienaga = [inv(tramo(3,4),'La Laguna (R)'), inv(tramo(2,3),'La Cotorra (R)'), inv(tramo(1,2),'Los Tablones (R)'), inv(tramo(0,1),'La Ciénaga · meta')];
  bajarACienaga[0].de = 'El Cruce (R)';
  const r36 = ida(7).concat([Object.assign(tramo(10,11), {de:'La Compartición'}), tramo(11,12), tramo(12,13)], bajarACienaga);
  const RUTAS = {
    tetero: {n:'La Ciénaga → Pico → Tetero', corta:'Pico → Tetero', seg: ida(14), clave:['El Cruce','La Compartición','Cima']},
    r36: {n:'Pico Duarte Express 36 km', corta:'Express 36 km', seg: r36, clave:['Agüita Fría','La Compartición','La Ciénaga · meta'], record:355.6, recordTxt:'5:55:36 (Gerson Silven, 2023)'},
    r46: {n:'Pico Duarte Express 46 km', corta:'Express 46 km', seg: ida(9).concat([tramo(9,10), tramo(10,11), tramo(11,12), tramo(12,13)], bajarACienaga),
      clave:['La Compartición','Cima','La Ciénaga · meta'], record:378.7, recordTxt:'6:18:41 (Livio Feliz, 2023)'}
  };
  const totRuta = k => RUTAS[k].seg.reduce((o, s) => ({km:o.km + s.km, up:o.up + s.up, dn:o.dn + s.dn}), {km:0, up:0, dn:0});

  /* ===== eventos ===== */
  const PARADAS_PICO = {'Los Tablones':3, 'El Cruce':5, 'Agüita Fría':5, 'La Compartición':7, 'Cima':10, 'La Compartición (R)':5, 'Agüita Fría (R)':5, 'El Cruce (R)':5};
  const EVENTOS_DEF = [
    {id:'pico2027', ruta:'tetero', n:'Ciénaga → Pico → Tetero', fecha:'2027-01-22', salida:'06:00', paradas:'pico',
      cortes:[{p:'Cima', tipo:'salirHora', v:'12:40'}, {p:'La Compartición (R)', tipo:'salirHora', v:'14:15'}]},
    {id:'x36', ruta:'r36', n:'Express 36 km', fecha:null, salida:'06:00', paradas:'carrera',
      cortes:[{p:'Agüita Fría', tipo:'transcurrido', v:285}, {p:'La Compartición', tipo:'transcurrido', v:390}, {p:'La Ciénaga · meta', tipo:'transcurrido', v:720}]},
    {id:'x46', ruta:'r46', n:'Express 46 km', fecha:null, salida:'05:30', paradas:'carrera', cortes:[]}
  ];
  const eventos = () => { const e = leer(K.ev, null); return Array.isArray(e) && e.length ? e : EVENTOS_DEF.map(x => JSON.parse(JSON.stringify(x))); };
  const setEventos = l => escribir(K.ev, l);

  /* ===== modelo =====
     tiempo de un tramo (min) = r × (km + D+/100 + D−/F), con ajuste por altura (>2.500 m) y cansancio (después de N horas).
     r: min por km-esfuerzo · F: factor de bajada (más alto = bajas más rápido). */
  const MOD_DEF = {alt:0.06, cans:0.01, cansDesde:3, pesoEsc:0, pesoCorp:83, cargaPico:null, fMaq:1.15, diasVentana:28, vidaMedia:14, rDef:8.3, FDef:150, rCDef:7.2, FCDef:180, factorTrillo:1.15};
  const mod = () => Object.assign({}, MOD_DEF, leer(K.mod, {}));
  const setMod = p => escribir(K.mod, Object.assign(mod(), p));
  function cuantil(xs, q){ // xs: [[valor, peso]]
    const v = xs.filter(x => isFinite(x[0]) && x[1] > 0).sort((a, b) => a[0] - b[0]); if (!v.length) return null;
    const tot = v.reduce((s, x) => s + x[1], 0); let acc = 0;
    for (const x of v){ acc += x[1]; if (acc >= q * tot) return x[0]; } return v[v.length-1][0]; }
  function estimar(R, hasta, techo, M){
    M = M || mod(); hasta = hasta || Date.now(); techo = techo || zonas().techo;
    const desde = hasta - M.diasVentana * 864e5, sub = [], subS = [], baj = [], llano = []; let nTrotes = 0;
    (R || []).filter(e => e.ini && e.ini <= hasta && e.ini >= desde && e.muestras).forEach(e => {
      // las escaleras y la escaladora no entran al modelo del trillo (pesoEsc = 0): su km-e sale más lento por diseño
      const w = Math.pow(0.5, (hasta - e.ini) / 864e5 / M.vidaMedia) * (e.tipo === 'escaleras' ? M.pesoEsc : 1);
      if (!(w > 0)) return;
      // corrección: máquina (piso liso, sin piedras) y peso del chaleco llevados al día del Pico
      const kR = (e.modalidad === 'caminadora' ? M.fMaq : 1) * kCarga(e.carga, M);
      const esTrote = e.modalidad === 'correr' && (e.tipo === 'cardio' || e.tipo === 'salida');
      if (esTrote && (e.muestras.llano || []).length) nTrotes++;
      (e.muestras.sub || []).forEach(m => { if (!(m.kmE > 0.03 && m.min > 0)) return; const r = m.min / m.kmE * kR; if (r < 3 || r > 30) return;
        const p = w * Math.min(3, m.kmE) * (m.peso == null ? 1 : m.peso); sub.push([r, p]);
        if (m.fc == null) subS.push([r, p * 0.5]); else if (m.fc <= techo + 5) subS.push([r, p]); });
      (e.muestras.baj || []).forEach(m => { if (isFinite(m.F) && m.F >= 80 && m.F <= 400) baj.push([m.F, w * Math.min(3, (m.dn || 100) / 100) * (m.peso == null ? 1 : m.peso)]); });
      if (esTrote) (e.muestras.llano || []).forEach(m => { if (m.p > 180 && m.p < 900) llano.push([m.p, w]); });
    });
    const rS = cuantil(subS.length ? subS : sub, 0.5), rC = cuantil(sub, 0.25), FS = cuantil(baj, 0.5), FC = cuantil(baj, 0.75);
    const pL = nTrotes >= 3 ? cuantil(llano, 0.5) : null;
    const sost = {r: rS != null ? rS : M.rDef, F: FS != null ? FS : M.FDef, n: subS.length, nb: baj.length, def: rS == null, defF: FS == null};
    const carr = {r: rC != null ? Math.min(rC, sost.r) : Math.min(M.rCDef, sost.r), F: FC != null ? Math.max(FC, sost.F) : Math.max(M.FCDef, sost.F), n: sub.length, nb: baj.length, def: rC == null, defF: FC == null};
    sost.pLlano = pL; carr.pLlano = pL != null ? cuantil(llano, 0.25) : null;
    return {sost, carr, pLlano: pL, nLlano: llano.length, nTrotes, desde, hasta};
  }
  /* peso: entrenar con menos carga que el día del Pico te hace ver más rápido de lo que serás allá */
  function kCarga(carga, M){ M = M || mod(); if (carga == null || M.cargaPico == null) return 1; return (M.pesoCorp + M.cargaPico) / (M.pesoCorp + carga); }
  /* m/min en una máquina → m/min equivalentes en el Pico (terreno, altura media y peso) */
  function equivPico(mmin, carga, M){ M = M || mod(); return mmin / (M.fMaq * (1 + M.alt)) / kCarga(carga, M); }
  /* ===== máquinas (catálogo compartido) ===== */
  const MAQ_DEF = [{id:'cam1', tipo:'caminadora', n:'Caminadora', gym:'Gimnasio', inclMax:20, pasoVel:0.1, pasoIncl:1},
    {id:'m1', tipo:'escaladora', n:'Escaladora', gym:'Gimnasio', cm:19.5, huella:24.5, niveles:20, epm:'33, 43, 56, 67'},
    {id:'caj38', tipo:'cajon', n:'Cajón de 38 cm', cm:38}, {id:'caj46', tipo:'cajon', n:'Cajón de 46 cm', cm:46}];
  function maquinas(tipo){ let L = leer(K.maq, null);
    if (!Array.isArray(L)) { L = MAQ_DEF.map(x => Object.assign({}, x));
      const viejas = leer('pev_esc_maquinas_v1', null);   // las escaladoras de la v0.5 pasan solas
      if (Array.isArray(viejas) && viejas.length) L = L.filter(m => m.tipo !== 'escaladora').concat(viejas.map(m => Object.assign({}, m, {tipo: 'escaladora'})));
      escribir(K.maq, L); }
    return tipo ? L.filter(m => m.tipo === tipo) : L; }
  /* inclinación real de una caminadora, medida con un nivel de burbuja (grados):
     gPiso = el piso junto a la máquina (vacío: se supone igual a la banda en 0 %), g0 = la banda en 0 %, gMax = la banda al máximo.
     Entre 0 y el máximo el ángulo cambia en línea recta. Sin medición: la pantalla dice la verdad. */
  const esNum = x => typeof x === 'number' && isFinite(x);
  function calInclinacion(m){ if (!m || !esNum(m.g0) || !esNum(m.gMax) || !(m.inclMax > 0) || !(m.gMax > m.g0)) return null;
    const piso = esNum(m.gPiso), gP = piso ? m.gPiso : m.g0; return {a0: m.g0 - gP, aM: m.gMax - gP, supuestoPiso: !piso}; }
  function inclReal(m, pantalla){ const c = calInclinacion(m); if (!c) return pantalla;
    const a = c.a0 + (c.aM - c.a0) * Math.max(0, pantalla) / m.inclMax; return Math.round(Math.tan(a * Math.PI / 180) * 1000) / 10; }
  function guardarMaquinas(tipo, lista){ escribir(K.maq, maquinas().filter(m => m.tipo !== tipo).concat(lista.map(m => Object.assign({}, m, {tipo})))); }
  /* ===== «Pico en la caminadora» =====
     Cada tramo elegido: la inclinación real (tope de la máquina) y la velocidad que da tu ritmo en la montaña,
     más rápida por el factor de máquina y corregida por el peso. pct = parte de cada tramo (por su subida). */
  function planCaminadora(idx, pct, P, o){
    o = o || {}; const M = o.M || mod(), seg = RUTAS.tetero.seg, inclMax = o.inclMax || 20, pv = o.pasoVel || 0.1, pi = o.pasoIncl || 1, f = M.fMaq * kCarga(o.carga, M);   // más liviano que el día del Pico → más rápido para igualar el esfuerzo
    const rd = (x, p) => Math.round(x / p) * p, pasos = [];
    (idx || []).slice().sort((a, b) => a - b).forEach(i => { const s = seg[i]; if (!s) return;
      const g = (s.up - s.dn) / (s.km * 10), tM = P.r * (s.km + s.up / 100 + s.dn / P.F);
      if (g <= 2) { if (o.bajadas === 'saltar') return; const vel = Math.max(3, Math.min(5, rd(s.km / tM * 60, pv)));
        pasos.push({i, n: s.de + ' → ' + s.a, incl: 0, vel: +vel.toFixed(1), min: +(pct * s.km / vel * 60).toFixed(1), up: 0, g: +g.toFixed(1), bajada: true}); return; }
      // la inclinación de pantalla cuya pendiente real se acerca más a la del tramo (con la máquina calibrada no son iguales)
      let incl = pi, mejor = 1e9; for (let p = pi; p <= inclMax + 1e-9; p += pi) { const d = Math.abs(inclReal(o.maq, p) - g); if (d < mejor - 1e-9) { mejor = d; incl = Math.round(p * 10) / 10; } }
      const real = inclReal(o.maq, incl), vV = s.up / tM * f;                 // m/min de subida en la máquina
      const sen = (real / 100) / Math.sqrt(1 + (real / 100) ** 2), vel = Math.max(1, rd(vV / sen * 60 / 1000, pv));
      const vReal = vel * 1000 / 60 * sen, up = pct * (s.up - s.dn);
      pasos.push({i, n: s.de + ' → ' + s.a, incl, real, vel: +vel.toFixed(1), min: +(up / vReal).toFixed(1), up: Math.round(up), g: +g.toFixed(1), mmin: +vReal.toFixed(1), mminPico: +(s.up / tM).toFixed(1)}); });
    return {pasos, min: +pasos.reduce((a, p) => a + p.min, 0).toFixed(1), up: pasos.reduce((a, p) => a + p.up, 0)};
  }
  /* recorrido virtual: con los metros que subes, dónde estarías en la subida del Pico (D+ acumulado hasta la Cima) */
  const SUBIDA = PTS.slice(0, 10).map(p => [p[0], p[2]]);
  const DESDES = ['La Ciénaga', 'Los Tablones', 'La Compartición'];
  function posVirtual(up, desde){
    const i0 = Math.max(0, SUBIDA.findIndex(p => p[0] === desde)), base = SUBIDA[i0][1], tot = base + Math.max(0, up || 0);
    let k = SUBIDA.findIndex((p, j) => j > i0 && p[1] > tot);
    if (k === -1) return {desde: SUBIDA[i0][0], up, tot, cima: true, ultimo: 'Cima', idx: SUBIDA.length - 1, falta: 0, pasados: SUBIDA.length - 1 - i0};
    const prev = SUBIDA[k-1], sig = SUBIDA[k];
    return {desde: SUBIDA[i0][0], up, tot, cima: false, ultimo: prev[0], sig: sig[0], idx: k - 1, falta: sig[1] - tot, pct: (tot - prev[1]) / (sig[1] - prev[1]),
      aCima: SUBIDA[SUBIDA.length-1][1] - tot, pasados: k - 1 - i0}; }
  /* predicción: devuelve los puntos con minutos transcurridos (con paradas), la llegada y la salida de cada uno */
  function predecir(rutaK, P, opt){
    opt = opt || {}; const M = opt.M || mod(), ruta = RUTAS[rutaK], par = opt.paradas === 'pico' ? PARADAS_PICO : opt.paradas === 'carrera' ? null : (opt.paradas || null);
    let t = 0, mov = 0; const pts = [{p: ruta.seg[0].de, llega: 0, sale: 0, km: 0}]; let km = 0;
    ruta.seg.forEach((s, i) => {
      const kmE = s.km + s.up / 100 + s.dn / P.F; let m = P.r * kmE, corre = false;
      const g = (s.up - s.dn) / (s.km * 1000);
      if (opt.correr && P.pLlano && g >= -0.08 && g <= 0.03){ // llanos y bajadas suaves (hasta −8 %) al ritmo de tus trotes, más lento por el trillo
        const run = s.km * P.pLlano * M.factorTrillo / 60 + 0.5 * P.r * s.up / 100; if (run < m) { m = run; corre = true; } }
      if (s.alt > 2500) m *= 1 + M.alt;
      const h = mov / 60; if (h > M.cansDesde) m *= 1 + M.cans * (h - M.cansDesde);
      mov += m; t += m; km += s.km;
      const fin = i === ruta.seg.length - 1, stop = fin ? 0 : (par ? (par[s.a] || 0) : opt.paradas === 'carrera' ? 1 : 0);
      pts.push({p: s.a, llega: t, sale: t + stop, km, corre}); t += stop;
    });
    return {pts, total: pts[pts.length-1].llega, mov};
  }
  /* Día de evento: con las llegadas reales, el pronóstico de lo que falta.
     llegadas: {nombre de punto: min desde la salida}. Lo que falta se escala por cómo vas (real ÷ plan en lo hecho),
     dando más peso a lo último y sin pasar de ±40 %. Devuelve los puntos con plan, real y nuevo estimado. */
  function replan(pred, llegadas){
    const pts = pred.pts.map(x => Object.assign({}, x, {real: llegadas[x.p] != null ? llegadas[x.p] : null}));
    let ult = 0; pts.forEach((x, i) => { if (x.real != null) ult = i; });
    let num = 0, den = 0, prevR = 0, prevP = 0;
    pts.forEach((x, i) => { if (i === 0 || x.real == null) return; const w = 1 + i / pts.length; num += w * (x.real - prevR); den += w * (x.llega - prevP); prevR = x.real; prevP = x.llega; });
    const k = den > 0 ? Math.max(0.6, Math.min(1.4, num / den)) : 1;
    const base = pts[ult], tBase = base.real != null ? base.real : base.llega;
    pts.forEach((x, i) => { if (i <= ult) { x.est = x.real != null ? x.real : x.llega; return; }
      x.est = tBase + (base.sale - base.llega) + (x.llega - base.sale) * k; x.estSale = x.est + (x.sale - x.llega); });
    return {pts, k, ult, total: pts[pts.length-1].est}; }
  const minDesdeSalida = (t, salidaMs) => (t - salidaMs) / 60000;
  /* cortes: devuelve [{p, tipo, v, ok, margen (min)}] */
  function revisarCortes(ev, pred){ const sal = hm(ev.salida);
    return (ev.cortes || []).map(c => { const x = pred.pts.find(q => q.p === c.p); if (!x) return Object.assign({}, c, {ok:null});
      if (c.tipo === 'salirHora'){ const lim = hm(c.v) - sal; return Object.assign({}, c, {ok: x.sale <= lim, margen: lim - x.sale}); }
      return Object.assign({}, c, {ok: x.llega <= c.v, margen: c.v - x.llega}); }); }

  /* ===== horas y sol ===== */
  const hm = s => { const m = String(s || '').match(/^(\d{1,2}):(\d{2})$/); return m ? (+m[1]) * 60 + (+m[2]) : null; };
  const reloj = min => { min = Math.round(min); const h = Math.floor(min / 60) % 24, m = ((min % 60) + 60) % 60, h12 = h % 12 || 12;
    return h12 + ':' + String(m).padStart(2, '0') + (h < 12 ? ' a.m.' : ' p.m.'); };
  const dur = min => { if (min == null || !isFinite(min)) return '—'; min = Math.round(min); const neg = min < 0; min = Math.abs(min);
    return (neg ? '−' : '') + Math.floor(min / 60) + ':' + String(min % 60).padStart(2, '0'); };
  /* puesta del sol (NOAA, horizonte plano) en minutos locales; zona del Pico, UTC−4 */
  function solDe(iso, lat, lon, tz){ lat = lat == null ? 19.07 : lat; lon = lon == null ? -70.9 : lon; tz = tz == null ? -4 : tz;
    const D2R = Math.PI / 180, d = new Date(iso + 'T12:00:00Z'), y = d.getUTCFullYear();
    const doy = Math.round((Date.UTC(y, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(y, 0, 1)) / 864e5) + 1, g = 2 * Math.PI / 365 * (doy - 1);
    const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2*g) - 0.040849 * Math.sin(2*g));
    const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2*g) + 0.000907 * Math.sin(2*g) - 0.002697 * Math.cos(3*g) + 0.00148 * Math.sin(3*g);
    const la = lat * D2R, c = Math.cos(90.833 * D2R) / (Math.cos(la) * Math.cos(dec)) - Math.tan(la) * Math.tan(dec);
    const ha = Math.acos(Math.max(-1, Math.min(1, c))) / D2R;
    return {amanece: 720 - 4 * (lon + ha) - eq + tz * 60, atardece: 720 - 4 * (lon - ha) - eq + tz * 60}; }

  /* ===== GPX / TCX ===== */
  const R0 = 6371000, rad = x => x * Math.PI / 180;
  function hav(a, b){ const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat/2)**2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon/2)**2; return 2 * R0 * Math.asin(Math.min(1, Math.sqrt(h))); }
  function parseTrack(txt){
    const pts = []; txt = String(txt || '');
    if (/<trkpt/i.test(txt)){
      const re = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/gi; let m;
      while ((m = re.exec(txt))){ const at = m[1], b = m[2];
        const lat = +((at.match(/lat\s*=\s*"([-\d.]+)"/) || [])[1]), lon = +((at.match(/lon\s*=\s*"([-\d.]+)"/) || [])[1]);
        const ele = (b.match(/<ele>([-\d.]+)<\/ele>/i) || [])[1], t = (b.match(/<time>([^<]+)<\/time>/i) || [])[1], hr = (b.match(/<(?:\w+:)?hr>(\d+)<\/(?:\w+:)?hr>/i) || [])[1];
        if (isFinite(lat) && isFinite(lon)) pts.push({lat, lon, ele: ele != null ? +ele : null, t: t ? Date.parse(t) : null, hr: hr ? +hr : null}); }
    } else if (/<Trackpoint/i.test(txt)){
      const re = /<Trackpoint>([\s\S]*?)<\/Trackpoint>/gi; let m;
      while ((m = re.exec(txt))){ const b = m[1];
        const lat = +((b.match(/<LatitudeDegrees>([-\d.]+)</) || [])[1]), lon = +((b.match(/<LongitudeDegrees>([-\d.]+)</) || [])[1]);
        const ele = (b.match(/<AltitudeMeters>([-\d.]+)</) || [])[1], t = (b.match(/<Time>([^<]+)</) || [])[1], hr = (b.match(/<HeartRateBpm>\s*<Value>(\d+)</) || [])[1];
        if (isFinite(lat) && isFinite(lon)) pts.push({lat, lon, ele: ele != null ? +ele : null, t: t ? Date.parse(t) : null, hr: hr ? +hr : null}); }
    }
    return pts.filter(p => p.t != null).sort((a, b) => a.t - b.t);
  }
  /* muestras de un recorrido: trozos de ~250 m (o 25 m de desnivel) → subida, bajada o llano */
  function analizarTrack(pts, o){
    o = o || {}; if (pts.length < 10) return null;
    // distancia acumulada y altura suavizada (±60 m de recorrido)
    const d = [0]; for (let i = 1; i < pts.length; i++) d.push(d[i-1] + hav(pts[i-1], pts[i]));
    const tieneEle = pts.filter(p => p.ele != null).length > pts.length * 0.5;
    const ele = pts.map((p, i) => { if (!tieneEle) return 0; let s = 0, n = 0;
      for (let j = i; j >= 0 && d[i] - d[j] <= 60; j--) if (pts[j].ele != null) { s += pts[j].ele; n++; }
      for (let j = i + 1; j < pts.length && d[j] - d[i] <= 60; j++) if (pts[j].ele != null) { s += pts[j].ele; n++; }
      return n ? s / n : 0; });
    // movimiento: tramos lentos (<0,3 m/s) o huecos de más de 60 s no cuentan
    const mov = [0]; for (let i = 1; i < pts.length; i++){ const dt = (pts[i].t - pts[i-1].t) / 1000, v = (d[i] - d[i-1]) / Math.max(1, dt);
      mov.push(mov[i-1] + (dt <= 60 && v >= 0.3 ? dt : 0)); }
    // desnivel con histéresis de 4 m
    let up = 0, dn = 0, ref = ele[0]; const upA = [0], dnA = [0];
    for (let i = 1; i < pts.length; i++){ const x = ele[i]; if (x - ref >= 4) { up += x - ref; ref = x; } else if (ref - x >= 4) { dn += ref - x; ref = x; } upA.push(up); dnA.push(dn); }
    const kU = o.subidaReal && up > 0 ? o.subidaReal / up : 1, kD = o.bajadaReal && dn > 0 ? o.bajadaReal / dn : 1;
    const trozos = []; let a = 0;
    for (let i = 1; i < pts.length; i++){
      const dd = d[i] - d[a], dz = Math.abs(ele[i] - ele[a]);
      if (dd >= 250 || (dz >= 25 && dd >= 60) || i === pts.length - 1){
        const km = dd / 1000, u = (upA[i] - upA[a]) * kU, w = (dnA[i] - dnA[a]) * kD, min = (mov[i] - mov[a]) / 60;
        const hs = pts.slice(a, i + 1).map(p => p.hr).filter(x => x), fc = hs.length ? hs.reduce((s, x) => s + x, 0) / hs.length : null;
        const g = km > 0 ? (u - w) / (km * 1000) : 0;
        if (min > 0.2 && km > 0.02) trozos.push({km, up: u, dn: w, min, fc, tipo: g > 0.06 ? 'sub' : g < -0.06 ? 'baj' : 'llano'});
        a = i; }
    }
    // unir trozos seguidos del mismo tipo en muestras más largas
    const unidos = []; trozos.forEach(t => { const u = unidos[unidos.length-1];
      if (u && u.tipo === t.tipo && u.km < 1.5){ const n = u.min + t.min; u.fc = (u.fc != null && t.fc != null) ? (u.fc * u.min + t.fc * t.min) / n : (u.fc != null ? u.fc : t.fc);
        u.km += t.km; u.up += t.up; u.dn += t.dn; u.min = n; } else unidos.push(Object.assign({}, t)); });
    const subs = unidos.filter(t => t.tipo === 'sub').map(t => ({kmE: t.km + t.up / 100 + t.dn / 150, min: t.min, fc: t.fc != null ? Math.round(t.fc) : null}));
    const rSes = cuantil(subs.map(s => [s.min / s.kmE, s.kmE]), 0.5) || MOD_DEF.rDef;
    const bajs = unidos.filter(t => t.tipo === 'baj' && t.dn >= 30).map(t => { const den = t.min / rSes - t.km - t.up / 100;
      return den > 0.05 ? {F: Math.max(80, Math.min(400, t.dn / den)), dn: Math.round(t.dn)} : null; }).filter(x => x);
    const llanos = unidos.filter(t => t.tipo === 'llano' && t.km >= 0.4).map(t => ({p: Math.round(t.min * 60 / t.km), fc: t.fc != null ? Math.round(t.fc) : null}));
    const hrs = pts.map(p => p.hr).filter(x => x), movMin = mov[mov.length-1] / 60;
    return {ini: pts[0].t, fin: pts[pts.length-1].t, km: +(d[d.length-1] / 1000).toFixed(2), up: Math.round(up * kU), dn: Math.round(dn * kD),
      upGps: Math.round(up), dnGps: Math.round(dn), min: Math.round(movMin), minTotal: Math.round((pts[pts.length-1].t - pts[0].t) / 60000),
      fc: hrs.length ? Math.round(hrs.reduce((s, x) => s + x, 0) / hrs.length) : null, fcMax: hrs.length ? Math.max(...hrs) : null,
      tieneEle, rSes: +rSes.toFixed(2), muestras: {sub: subs, baj: bajs, llano: llanos}};
  }
  return {K, leer, escribir, glob, setGlob, zonas, setZonas, registro, agregar, importarRegistro, PTS, RUTAS, totRuta,
    PARADAS_PICO, EVENTOS_DEF, eventos, setEventos, MOD_DEF, mod, setMod, cuantil, estimar, predecir, revisarCortes, kCarga, equivPico, MAQ_DEF, maquinas, guardarMaquinas, planCaminadora,
    calInclinacion, inclReal, SUBIDA, DESDES, posVirtual, replan, minDesdeSalida,
    hm, reloj, dur, solDe, hav, parseTrack, analizarTrack};
})();
if (typeof module !== 'undefined') module.exports = PEV;
