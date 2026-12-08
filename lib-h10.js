/* lib-h10.js · Pico en vivo v0.3
   Funciones compartidas para la banda Polar H10 (sirven también con la H9 donde solo hacen falta los RR):
   - DFA α1 sobre intervalos RR, con corrección de artefactos.
   - Cliente del servicio PMD de Polar (ECG y acelerómetro de la H10).
   - Frecuencia respiratoria estimada desde el acelerómetro o desde los RR (experimental).
   No guarda nada ni toca la pantalla: solo calcula y habla con la banda. */
'use strict';
const H10 = (() => {
  /* ---------- utilidades ---------- */
  const mediana = a => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n-1)/2] : (s[n/2-1] + s[n/2]) / 2) : NaN; };
  const media = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
  function regresion(xs, ys){ const n = xs.length; if (n < 2) return null;
    const mx = media(xs), my = media(ys); let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++){ const dx = xs[i]-mx, dy = ys[i]-my; sxy += dx*dy; sxx += dx*dx; syy += dy*dy; }
    if (!sxx) return null; const m = sxy/sxx; return {m, b: my - m*mx, r2: syy ? (sxy*sxy)/(sxx*syy) : 0, n}; }

  /* ---------- RR: artefactos ---------- */
  // Un latido es artefacto si se sale más de `umbral` (20 %) de la mediana local de 11 latidos, o si es imposible (<250 o >2000 ms).
  // Se reemplaza por esa mediana. Devuelve los RR corregidos y cuántos se tocaron.
  function limpiarRR(rr, umbral = 0.2){
    const out = new Array(rr.length); let art = 0;
    for (let i = 0; i < rr.length; i++){
      const v = rr.slice(Math.max(0, i-5), Math.min(rr.length, i+6)).filter(x => x >= 250 && x <= 2000);
      const med = v.length ? mediana(v) : rr[i];
      const malo = rr[i] < 250 || rr[i] > 2000 || Math.abs(rr[i] - med) > umbral * med;
      if (malo){ art++; out[i] = med; } else out[i] = rr[i];
    }
    return {rr: out, art};
  }

  /* ---------- DFA α1 (escalas de 4 a 16 latidos) ---------- */
  function dfa(rr, nMin = 4, nMax = 16){
    const N = rr.length; if (N < nMax * 4) return NaN;
    const m = media(rr), y = new Float64Array(N); let s = 0;
    for (let i = 0; i < N; i++){ s += rr[i] - m; y[i] = s; }
    const lx = [], ly = [];
    for (let n = nMin; n <= nMax; n++){
      const nb = Math.floor(N / n); if (nb < 2) continue;
      const xm = (n - 1) / 2, sxx = n * (n*n - 1) / 12; let F2 = 0;
      for (let b = 0; b < nb; b++){
        const o = b * n; let ym = 0; for (let k = 0; k < n; k++) ym += y[o+k]; ym /= n;
        let sxy = 0; for (let k = 0; k < n; k++) sxy += (k - xm) * (y[o+k] - ym);
        const sl = sxy / sxx;
        for (let k = 0; k < n; k++){ const r = y[o+k] - (ym + sl * (k - xm)); F2 += r*r; }
      }
      const F = Math.sqrt(F2 / (nb * n)); if (F > 0){ lx.push(Math.log10(n)); ly.push(Math.log10(F)); }
    }
    const r = regresion(lx, ly); return r ? r.m : NaN;
  }
  // α1 de una ventana de RR crudos: limpia, calcula y dice si la ventana vale (<3 % de artefactos y ≥ 80 latidos).
  function alfa1(rrCrudos){
    const n = rrCrudos.length; if (n < 64) return {a1: null, n, artPct: null, vale: false, hr: null};
    const L = limpiarRR(rrCrudos), artPct = 100 * L.art / n;
    const a1 = dfa(L.rr), hr = 60000 / media(L.rr);
    return {a1: isFinite(a1) ? Math.round(a1*1000)/1000 : null, n, artPct: Math.round(artPct*10)/10, vale: isFinite(a1) && artPct < 3 && n >= 80, hr: Math.round(hr*10)/10};
  }
  // Toma de una serie [[tMs, rr], ...] (ordenada) los RR de los últimos `durS` segundos hasta tFin.
  function ventana(serie, tFin, durS = 120){ const t0 = tFin - durS*1000, out = [];
    for (let i = serie.length - 1; i >= 0; i--){ const t = serie[i][0]; if (t > tFin) continue; if (t <= t0) break; out.push(serie[i][1]); }
    return out.reverse(); }

  /* ---------- umbrales desde una rampa ---------- */
  // pts: [{hr, a1, vale}]. Regresión del pulso sobre α1 (como en los trabajos de Rogers) con las ventanas que valen
  // y α1 entre 0,2 y 1,5. Devuelve el pulso en α1 = 0,75 (primer umbral) y 0,5 (segundo), y si se puede confiar.
  function umbrales(pts){
    const v = pts.filter(p => p.vale && p.a1 != null && p.a1 >= 0.2 && p.a1 <= 1.5 && p.hr);
    const r = regresion(v.map(p => p.a1), v.map(p => p.hr));
    if (!r || v.length < 6) return {ok: false, motivo: 'pocas ventanas válidas (' + v.length + ', hacen falta 6)', n: v.length};
    if (r.m >= 0) return {ok: false, motivo: 'α1 no bajó al subir el pulso', n: v.length, r2: r.r2};
    const hr075 = r.b + r.m * 0.75, hr05 = r.b + r.m * 0.5;
    const a1s = v.map(p => p.a1), cruza075 = Math.min(...a1s) <= 0.75 && Math.max(...a1s) >= 0.75, cruza05 = Math.min(...a1s) <= 0.5;
    const fiable = r.r2 >= 0.6 && v.length >= 8 && cruza075;
    return {ok: true, hr075: Math.round(hr075), hr05: Math.round(hr05), r2: Math.round(r.r2*100)/100, n: v.length, cruza075, cruza05, fiable,
      motivo: fiable ? '' : (!cruza075 ? 'α1 nunca cruzó 0,75' : r.r2 < 0.6 ? 'la relación pulso–α1 es débil (r² ' + (Math.round(r.r2*100)/100) + ')' : 'pocas ventanas (' + v.length + ')')};
  }

  /* ---------- respiración (experimental) ---------- */
  function suavizar(a, w){ const n = a.length; if (w <= 1) return Float64Array.from(a); const h = Math.floor(w/2), c = new Float64Array(n+1), out = new Float64Array(n);
    for (let i = 0; i < n; i++) c[i+1] = c[i] + a[i];
    for (let j = 0; j < n; j++){ const lo = Math.max(0, j-h), hi = Math.min(n-1, j+h); out[j] = (c[hi+1] - c[lo]) / (hi - lo + 1); }
    return out; }
  // Cuenta ciclos de una señal muestreada a hz: quita la línea base (8 s), suaviza (0,6 s, dos veces) y cuenta cruces hacia arriba con histéresis.
  function ciclos(sig, hz){
    const base = suavizar(sig, Math.round(8*hz)); let x = sig.map((v, i) => v - base[i]);
    const w = Math.max(1, Math.round(0.6*hz)); x = suavizar(suavizar(x, w), w);
    const sd = Math.sqrt(media(Array.from(x, v => v*v))); if (!(sd > 0)) return null;
    const h = 0.3 * sd; let est = 0; const cr = [];
    for (let i = 0; i < x.length; i++){ if (est <= 0 && x[i] > h){ est = 1; cr.push(i); } else if (est >= 0 && x[i] < -h) est = -1; }
    if (cr.length < 3) return {rpm: null, sd};
    const iv = []; for (let i = 1; i < cr.length; i++) iv.push((cr[i] - cr[i-1]) / hz);
    const rpm = 60 / media(iv), cv = Math.sqrt(media(iv.map(d => (d - media(iv))**2))) / media(iv);
    return {rpm: Math.round(rpm*10)/10, cv: Math.round(cv*100)/100, sd, ciclos: cr.length - 1, dudosa: cv > 0.45 || rpm < 4 || rpm > 60};
  }
  // xyz: [[x,y,z], ...] en mG a `hz`. Usa los últimos `seg` segundos y el eje que más se mueve en la banda de la respiración.
  function respDesdeAcc(xyz, hz, seg = 60){
    const n = Math.min(xyz.length, Math.round(hz*seg)); if (n < hz*20) return null;
    const d = xyz.slice(xyz.length - n); let mejor = null;
    for (let e = 0; e < 3; e++){ const r = ciclos(d.map(p => p[e]), hz); if (r && r.rpm != null && (!mejor || r.sd > mejor.sd)) mejor = Object.assign({eje: 'xyz'[e]}, r); }
    return mejor;
  }
  // rrSerie: [[tMs, rr]]: remuestrea el tacograma a 4 Hz (arritmia sinusal respiratoria) y cuenta ciclos. Débil con pulso alto.
  function respDesdeRR(rrSerie, tFin, seg = 60){
    const pts = rrSerie.filter(p => p[0] > tFin - seg*1000 && p[0] <= tFin); if (pts.length < 30) return null;
    const L = limpiarRR(pts.map(p => p[1])).rr, hz = 4, t0 = pts[0][0], out = []; let j = 0;
    for (let t = t0; t <= pts[pts.length-1][0]; t += 1000/hz){ while (j < pts.length - 2 && pts[j+1][0] < t) j++;
      const a = pts[j][0], b = pts[j+1][0], f = b > a ? Math.min(1, Math.max(0, (t - a)/(b - a))) : 0; out.push(L[j] + f*(L[j+1] - L[j])); }
    const r = ciclos(out, hz); return r && r.rpm != null ? r : null;
  }

  /* ---------- servicio PMD de Polar (H10) ---------- */
  const PMD = { svc: 'fb005c80-02e7-f387-1cad-8acd2d8df0c8', cp: 'fb005c81-02e7-f387-1cad-8acd2d8df0c8', data: 'fb005c82-02e7-f387-1cad-8acd2d8df0c8' };
  const TIPO = {0: 'ecg', 1: 'ppg', 2: 'acc', 3: 'ppi', 5: 'gyro', 6: 'mag'};
  const cmdEcg = () => new Uint8Array([0x02, 0x00, 0x00, 0x01, 0x82, 0x00, 0x01, 0x01, 0x0E, 0x00]);               // 130 Hz, 14 bits
  const cmdAcc = (hz = 50, g = 8) => new Uint8Array([0x02, 0x02, 0x00, 0x01, hz & 0xff, hz >> 8, 0x01, 0x01, 0x10, 0x00, 0x02, 0x01, g, 0x00]); // hz, 16 bits, ±g
  const cmdParar = tipo => new Uint8Array([0x03, tipo]);
  function int24(dv, o){ const v = dv.getUint8(o) | (dv.getUint8(o+1) << 8) | (dv.getUint8(o+2) << 16); return v & 0x800000 ? v - 0x1000000 : v; }
  // Lee un paquete de datos PMD. ECG: µV. ACC: [x,y,z] en mG. Los marcos comprimidos (bit 0x80) se cuentan pero no se leen.
  function leerPaquete(dv){
    if (dv.byteLength < 10) return null;
    const tipo = TIPO[dv.getUint8(0)] || ('tipo' + dv.getUint8(0)), marco = dv.getUint8(9);
    let ts = 0; try { ts = Number(dv.getBigUint64(1, true)); } catch(e) { ts = dv.getUint32(1, true) + dv.getUint32(5, true) * 4294967296; }
    const p = {tipo, ts, marco, muestras: []};
    if (marco & 0x80){ p.comprimido = true; return p; }
    if (tipo === 'ecg' && marco === 0){ for (let o = 10; o + 2 < dv.byteLength; o += 3) p.muestras.push(int24(dv, o)); }
    else if (tipo === 'acc'){ const tam = marco === 0 ? 1 : marco === 1 ? 2 : marco === 2 ? 3 : 0; if (!tam){ p.desconocido = true; return p; }
      for (let o = 10; o + 3*tam - 1 < dv.byteLength; o += 3*tam){
        const r = k => tam === 1 ? dv.getInt8(o + k) : tam === 2 ? dv.getInt16(o + 2*k, true) : int24(dv, o + 3*k);
        p.muestras.push([r(0), r(1), r(2)]); } }
    else p.desconocido = true;
    return p;
  }
  // Conecta ECG y/o acelerómetro. onDatos(paquete) por cada paquete. Devuelve {parar(), respuestas}. Lanza error si la banda no tiene el servicio.
  async function conectarPMD(srv, opc, onDatos){
    const o = Object.assign({ecg: true, acc: true, accHz: 50, accG: 8, esperaMs: 4000}, opc || {});
    const svc = await srv.getPrimaryService(PMD.svc);
    const cp = await svc.getCharacteristic(PMD.cp), data = await svc.getCharacteristic(PMD.data);
    const respuestas = []; let esperando = null;
    cp.addEventListener('characteristicvaluechanged', ev => { const dv = ev.target.value, b = [];
      for (let i = 0; i < dv.byteLength; i++) b.push(dv.getUint8(i));
      respuestas.push(b); if (esperando && b[0] === 0xF0 && b[1] === esperando.op && b[2] === esperando.tipo){ const f = esperando.ok; esperando = null; f(b); } });
    data.addEventListener('characteristicvaluechanged', ev => { const p = leerPaquete(ev.target.value); if (p) onDatos(p); });
    await cp.startNotifications(); await data.startNotifications();
    const enviar = (cmd) => new Promise((ok, mal) => {
      const t = setTimeout(() => { esperando = null; mal(new Error('la banda no respondió al comando ' + cmd[0] + '/' + cmd[1])); }, o.esperaMs);
      esperando = {op: cmd[0], tipo: cmd[1], ok: b => { clearTimeout(t); const err = b[3]; if (err === 0 || err === 6) ok(b); else mal(new Error('la banda rechazó ' + (TIPO[cmd[1]] || cmd[1]) + ' (código ' + err + ')')); }};
      (cp.writeValueWithResponse ? cp.writeValueWithResponse(cmd) : cp.writeValue(cmd)).catch(e => { clearTimeout(t); esperando = null; mal(e); });
    });
    const activos = [];
    if (o.ecg){ await enviar(cmdEcg()); activos.push(0); }
    if (o.acc){ await enviar(cmdAcc(o.accHz, o.accG)); activos.push(2); }
    return { respuestas, activos,
      parar: async () => { for (const t of activos){ try { await enviar(cmdParar(t)); } catch(e) {} } try { await data.stopNotifications(); } catch(e) {} } };
  }

  return {limpiarRR, dfa, alfa1, ventana, umbrales, respDesdeAcc, respDesdeRR, ciclos, PMD, cmdEcg, cmdAcc, cmdParar, leerPaquete, conectarPMD, mediana, regresion};
})();
if (typeof module !== 'undefined') module.exports = H10;
