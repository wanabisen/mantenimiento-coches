// Motor de previsión de mantenimiento a partir del CSV de las hojas "GASTO ..."
// Funciona igual en el navegador y en Node (sin dependencias).

const DIA = 86400000;
const MES = 30.4375 * DIA;
const ANO = 365.25 * DIA;

// Valores por defecto cuando el registro no tiene historial suficiente
export const DEFECTOS = {
  revision: { meses: 12, km: 20000 },
  pastillasDel: { km: 50000 },
  pastillasTras: { km: 100000 },
  neumDel: { km: 50000 },
  neumTras: { km: 70000 },
  neumEdadMaxAnos: 8,
  amortiguadores: { km: 100000 },
  bateria: { anos: 5 },
};

// ---------- CSV ----------
export function parseCSV(texto) {
  const filas = [];
  let fila = [], campo = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === ',') { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo); filas.push(fila); fila = []; campo = '';
    } else campo += c;
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}

export function numero(s) {
  if (s == null) return NaN;
  let t = String(s).replace(/[€\s]/g, '');
  if (!t) return NaN;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  return parseFloat(t);
}

function fecha(s, anoRespaldo) {
  const m = String(s || '').trim().match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (!m) return null;
  let a = m[3] ? parseInt(m[3], 10) : anoRespaldo;
  if (!a) return null;
  if (a < 100) a += 2000;
  return new Date(Date.UTC(a, parseInt(m[2], 10) - 1, parseInt(m[1], 10)));
}

// ---------- Clasificación de cada línea del registro ----------
export function clasificar(motivo) {
  const t = motivo.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const del = /\bdel(ante(ras?)?|anteros?)?\b/.test(t);
  const tras = /\btras(eras?|eros?)?\b/.test(t);
  const out = [];
  if (/\bitv\b/.test(t)) out.push('itv');
  if (/revision/.test(t)) out.push('revision');
  if (/bateria/.test(t)) out.push('bateria');
  if (/amortiguador/.test(t)) out.push('amortiguadores');
  if (/pastilla|freno/.test(t)) {
    if (del || !tras) out.push('pastillasDel');
    if (tras || !del) out.push('pastillasTras');
  }
  if (/rueda|neumatico/.test(t)) {
    if (/\b4\b|todas/.test(t) || (!del && !tras)) out.push('neumDel', 'neumTras');
    else { if (del) out.push('neumDel'); if (tras) out.push('neumTras'); }
  }
  return out;
}

function kmEnTexto(motivo) {
  const nums = (motivo.match(/\d[\d.]*/g) || []).map(n => parseInt(n.replace(/\./g, ''), 10));
  const k = nums.filter(n => n >= 1000);
  return k.length ? Math.max(...k) : null;
}

// ---------- Lectura de la hoja ----------
export function leerHoja(texto) {
  const filas = parseCSV(texto);
  const iCab = filas.findIndex(f => (f[0] || '').trim().toUpperCase() === 'FECHA');
  const eventos = [];
  for (let i = iCab + 1; i < filas.length; i++) {
    const f = filas[i];
    if (!(f[0] || '').trim()) break;
    const ano = parseInt(f[3], 10) || null;
    const d = fecha(f[0], ano);
    const motivo = (f[2] || '').trim();
    const coste = numero(f[1]);
    if (!d) continue;
    eventos.push({ fecha: d, coste: isNaN(coste) ? 0 : coste, motivo, ano: ano || d.getUTCFullYear(), km: kmEnTexto(motivo), tipos: clasificar(motivo) });
  }
  const valor = etiqueta => {
    const f = filas.find(r => (r[0] || '').trim().toLowerCase() === etiqueta);
    return f ? f[1] : null;
  };
  return {
    eventos,
    kmActual: numero(valor('km')),
    fechaCompra: fecha(valor('fecha compra')),
  };
}

// ---------- Previsión ----------
function interpolarKm(anclas, d) {
  const t = d.getTime();
  let a = anclas[0], b = anclas[anclas.length - 1];
  for (let i = 0; i < anclas.length - 1; i++) {
    if (anclas[i].t <= t && anclas[i + 1].t >= t) { a = anclas[i]; b = anclas[i + 1]; break; }
  }
  if (b.t === a.t) return a.km;
  return a.km + (b.km - a.km) * (t - a.t) / (b.t - a.t);
}

function media(arr) { return arr.reduce((s, v) => s + v, 0) / arr.length; }
function ultimos2(arr) { return arr.slice(-2); }

const NOMBRES = {
  pastillasDel: 'Pastillas delanteras', pastillasTras: 'Pastillas traseras',
  neumDel: 'Neumáticos delanteros', neumTras: 'Neumáticos traseros',
  amortiguadores: 'Amortiguadores', bateria: 'Batería', revision: 'Revisión', itv: 'ITV',
};

export function prever(hoja, hoy = new Date(), historial = []) {
  const { eventos, kmActual, fechaCompra } = hoja;
  const compra = fechaCompra || eventos[0]?.fecha;
  // Anclas fecha→km: compra (0 km), líneas con km, instantáneas del historial y hoy
  const anclas = [{ t: compra.getTime(), km: 0 }];
  eventos.filter(e => e.km).forEach(e => anclas.push({ t: e.fecha.getTime(), km: e.km }));
  historial.forEach(h => anclas.push({ t: new Date(h.fecha).getTime(), km: h.km }));
  anclas.push({ t: hoy.getTime(), km: kmActual });
  anclas.sort((a, b) => a.t - b.t);
  eventos.forEach(e => { e.kmEst = e.km ?? Math.round(interpolarKm(anclas, e.fecha)); });

  // Ritmo: desde el ancla más reciente con al menos 6 meses de antigüedad
  const previas = anclas.filter(a => a.t <= hoy.getTime() - 6 * MES);
  const base = previas.length ? previas[previas.length - 1] : anclas[0];
  const kmMes = (kmActual - base.km) / ((hoy.getTime() - base.t) / MES) || 0;

  const fechaPorKm = km => new Date(hoy.getTime() + Math.max(0, km - kmActual) / Math.max(kmMes, 1) * MES);
  const res = [];

  const porKm = (tipo, defKm, edadMaxAnos) => {
    const cambios = eventos.filter(e => e.tipos.includes(tipo));
    const puntos = [{ km: 0, t: compra.getTime() }, ...cambios.map(e => ({ km: e.kmEst, t: e.fecha.getTime() }))];
    const intervalos = puntos.slice(1).map((p, i) => p.km - puntos[i].km).filter(v => v > 0);
    const intervalo = intervalos.length ? media(ultimos2(intervalos)) : defKm;
    const ult = puntos[puntos.length - 1];
    const usado = kmActual - ult.km;
    let desgaste = usado / intervalo;
    let fechaPrev = fechaPorKm(ult.km + intervalo);
    let detalle = `${fmtKm(usado)} / ~${fmtKm(intervalo)} km`;
    let porEdad = false;
    if (edadMaxAnos) {
      const edad = (hoy.getTime() - ult.t) / ANO;
      const limite = new Date(ult.t + edadMaxAnos * ANO);
      if (edad / edadMaxAnos > desgaste) { desgaste = edad / edadMaxAnos; detalle = `${fmtDec(edad)} / ${edadMaxAnos} años`; porEdad = true; }
      if (limite < fechaPrev) { fechaPrev = limite; porEdad = true; }
    }
    res.push({ tipo, nombre: NOMBRES[tipo], desgaste, fecha: fechaPrev, detalle, base: intervalos.length ? 'historial' : 'estándar', porEdad, ultimo: cambios.length ? cambios[cambios.length - 1].fecha : null });
  };

  porKm('neumDel', DEFECTOS.neumDel.km, DEFECTOS.neumEdadMaxAnos);
  porKm('neumTras', DEFECTOS.neumTras.km, DEFECTOS.neumEdadMaxAnos);
  porKm('pastillasDel', DEFECTOS.pastillasDel.km);
  porKm('pastillasTras', DEFECTOS.pastillasTras.km);
  porKm('amortiguadores', DEFECTOS.amortiguadores.km);

  // Batería: por tiempo
  {
    const cambios = eventos.filter(e => e.tipos.includes('bateria'));
    const ts = [compra.getTime(), ...cambios.map(e => e.fecha.getTime())];
    const ints = ts.slice(1).map((t, i) => t - ts[i]);
    const intervalo = ints.length ? media(ultimos2(ints)) : DEFECTOS.bateria.anos * ANO;
    const ult = ts[ts.length - 1];
    res.push({ tipo: 'bateria', nombre: NOMBRES.bateria, desgaste: (hoy.getTime() - ult) / intervalo, fecha: new Date(ult + intervalo),
      detalle: `${fmtDec((hoy.getTime() - ult) / ANO)} / ~${fmtDec(intervalo / ANO)} años`, base: ints.length ? 'historial' : 'estándar', ultimo: cambios.length ? new Date(ult) : null });
  }

  // Revisión: lo que llegue antes, tiempo o km
  {
    const revs = eventos.filter(e => e.tipos.includes('revision'));
    const ult = revs[revs.length - 1];
    const tUlt = ult ? ult.fecha.getTime() : compra.getTime();
    const kmUlt = ult ? ult.kmEst : 0;
    const porTiempo = new Date(tUlt + DEFECTOS.revision.meses * MES);
    const porKmF = fechaPorKm(kmUlt + DEFECTOS.revision.km);
    const dT = (hoy.getTime() - tUlt) / (DEFECTOS.revision.meses * MES);
    const dK = (kmActual - kmUlt) / DEFECTOS.revision.km;
    res.push({ tipo: 'revision', nombre: NOMBRES.revision, desgaste: Math.max(dT, dK), fecha: porTiempo < porKmF ? porTiempo : porKmF,
      detalle: dT >= dK ? `${Math.round((hoy.getTime() - tUlt) / MES)} / 12 meses` : `${fmtKm(kmActual - kmUlt)} / 20.000 km`, base: 'estándar', ultimo: ult ? ult.fecha : null });
  }

  // ITV (turismo en España): 1.ª a los 4 años, bienal hasta los 10, después anual
  {
    const itvs = eventos.filter(e => e.tipos.includes('itv'));
    const ult = itvs[itvs.length - 1];
    let prox;
    if (!ult) prox = new Date(compra.getTime() + 4 * ANO);
    else {
      const edad = (ult.fecha.getTime() - compra.getTime()) / ANO;
      prox = new Date(ult.fecha.getTime() + (edad < 9 ? 2 : 1) * ANO);
    }
    const periodo = ult ? prox.getTime() - ult.fecha.getTime() : 4 * ANO;
    const desde = ult ? ult.fecha.getTime() : compra.getTime();
    res.push({ tipo: 'itv', nombre: NOMBRES.itv, desgaste: (hoy.getTime() - desde) / periodo, fecha: prox,
      detalle: ult ? `Última anotada: ${fmtFecha(ult.fecha)}` : 'Ninguna anotada', base: 'normativa', vencida: prox < hoy, ultimo: ult ? ult.fecha : null });
  }

  res.forEach(r => {
    const meses = (r.fecha.getTime() - hoy.getTime()) / MES;
    r.meses = meses;
    r.estado = meses <= 3 ? 'r' : meses <= 12 ? 'a' : 'g';
    r.pct = Math.min(100, Math.round(r.desgaste * 100));
  });
  res.sort((a, b) => a.fecha - b.fecha);

  // Coste por año
  const costeAno = {};
  eventos.forEach(e => { costeAno[e.ano] = (costeAno[e.ano] || 0) + e.coste; });

  return { items: res, kmActual, kmMes, compra, costeAno, eventos };
}

// ---------- Formato ----------
export function fmtKm(n) { return Math.round(n).toLocaleString('es-ES', { useGrouping: true }).replace(/(\d)(?=(\d{3})+$)/g, '$1.'); }
export function fmtDec(n) { return n.toFixed(1).replace('.', ','); }
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function fmtFecha(d) { return `${MESES[d.getUTCMonth()]} ${d.getUTCFullYear()}`; }
export function fmtPrevision(r) {
  if (r.vencida) return 'Vencida o sin anotar';
  if (r.meses <= 0.5) return 'Ya';
  return fmtFecha(r.fecha);
}
