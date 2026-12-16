# Mantenimiento de los coches

Web que lee las hojas **GASTO MAZDA 3** y **GASTO KA** de Google Sheets y calcula cuándo toca cambiar cada elemento: neumáticos, pastillas, batería, amortiguadores, revisión e ITV.

## Cómo se actualiza

| Forma | Qué hace |
|---|---|
| **Automática, el día 1 de cada mes** | La GitHub Action `actualizar.yml` descarga los CSV publicados, los guarda en `data/` y añade los km al historial. |
| **Botón «Actualizar desde Sheets»** | Lee las hojas en el momento desde el navegador. No guarda nada. |
| **Botón «Guardar instantánea»** | Abre la Action en GitHub. Pulsa *Run workflow* para guardar los datos al momento. |

## Puesta en marcha

1. En `config.json`, el campo `csv` de cada coche tiene que apuntar a una URL que devuelva el CSV de la hoja. Sirve cualquiera de estas dos:
   - `https://docs.google.com/spreadsheets/d/ID/export?format=csv`: la hoja tiene que estar compartida como «Cualquier persona con el enlace». Exporta la primera pestaña. Si no es la primera, añade `&gid=NÚMERO`.
   - La URL de *Archivo → Compartir → Publicar en la web → CSV* (`.../pub?output=csv`).
2. En *Settings → Pages* del repo: *Deploy from a branch*, rama `main`, carpeta `/ (root)`.
3. En *Settings → Actions → General → Workflow permissions*: **Read and write permissions**.

## Formato que espera la hoja

- Una fila con `FECHA | COSTE | MOTIVO | AÑO` y, debajo, una línea por gasto. La lista termina en la primera fila vacía.
- Si en el «MOTIVO» pones los km (por ejemplo `Revisión 182000` o `Cambio ruedas delante 125000`), la previsión es más precisa.
- Filas `Km` y `Fecha Compra` en la columna A, con el valor en la B.
- Palabras clave que reconoce: ITV, revisión, batería, pastillas o freno, ruedas o neumáticos (`del`, `delante`, `tras`, `traseras`, `4`) y amortiguadores.

## Archivos

- `index.html`: la web.
- `js/motor.js`: lectura del CSV y cálculo de la previsión.
- `scripts/actualizar.mjs`: script de la Action.
- `data/`: últimos CSV guardados, `historial.json` (km por fecha) y `meta.json`.
