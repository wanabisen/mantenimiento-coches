// Descarga los CSV publicados de Google Sheets y guarda una instantánea en data/.
// Lo ejecuta la GitHub Action (mensual o a mano). Node 20+, sin dependencias.
import fs from 'node:fs';
import { leerHoja } from '../js/motor.js';

const config = JSON.parse(fs.readFileSync('config.json', 'utf8'));
const hoy = new Date().toISOString().slice(0, 10);
const histPath = 'data/historial.json';
const historial = fs.existsSync(histPath) ? JSON.parse(fs.readFileSync(histPath, 'utf8')) : {};
let errores = 0;

for (const coche of config.coches) {
  if (!coche.csv) { console.log(`${coche.nombre}: sin URL de CSV en config.json, se omite`); continue; }
  try {
    const r = await fetch(coche.csv, { redirect: 'follow' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const texto = await r.text();
    const hoja = leerHoja(texto);
    if (!hoja.eventos.length || isNaN(hoja.kmActual)) throw new Error('El CSV no tiene el formato esperado (FECHA / Km)');
    fs.writeFileSync(`data/${coche.id}.csv`, texto);
    const h = (historial[coche.id] ||= []);
    const ultimo = h[h.length - 1];
    if (!ultimo || ultimo.km !== hoja.kmActual) h.push({ fecha: hoy, km: hoja.kmActual });
    console.log(`${coche.nombre}: ${hoja.eventos.length} líneas, ${hoja.kmActual} km`);
  } catch (e) {
    errores++;
    console.error(`${coche.nombre}: ${e.message}`);
  }
}

fs.writeFileSync(histPath, JSON.stringify(historial, null, 2) + '\n');
fs.writeFileSync('data/meta.json', JSON.stringify({ actualizado: new Date().toISOString() }, null, 2) + '\n');
if (errores === config.coches.length) process.exit(1);
