#!/usr/bin/env node
// Códigos postales de España: CP → municipio (código INE) + coordenadas, solo con fuentes públicas.
//
//   node generar.mjs                  baja las fuentes a ./.cache y escribe ./datos
//   node generar.mjs --callejero x.zip --diccionario y.xlsx --gpkg z.gpkg   con ficheros ya bajados
//
// Requiere Node ≥ 22.5 (node:sqlite) y `npm install` (fflate). Ver README.md.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { strFromU8, unzipSync } from 'fflate'

const RAIZ = path.dirname(fileURLToPath(import.meta.url))
const CACHE = path.join(RAIZ, '.cache')
const DATOS = path.join(RAIZ, 'datos')

const URL_CALLEJERO = mmaaaa => `https://www.ine.es/prodyser/callejero/caj_esp/caj_esp_${mmaaaa}.zip`
const URL_DICCIONARIO = aa => `https://www.ine.es/daco/daco42/codmun/diccionario${aa}.xlsx`
const URL_GPKG = 'https://zenodo.org/records/23698419/files/codigos_postales_simplificado.gpkg?download=1'

// Reglas de limpieza del callejero (ver README, «Cómo se limpia»).
const RUIDO_TRAMOS = 2           // ≤ 2 tramos …
const RUIDO_PCT = 0.05           // … y < 5 % del CP: aparición suelta, se quita
const ERRATA_OTRA_PROVINCIA = 3  // municipio de otra provincia con ≤ 3 tramos: errata (salvo que sea su único CP)

const PROVINCIAS = {
  '01': 'Araba/Álava', '02': 'Albacete', '03': 'Alacant/Alicante', '04': 'Almería', '05': 'Ávila', '06': 'Badajoz',
  '07': 'Illes Balears', '08': 'Barcelona', '09': 'Burgos', '10': 'Cáceres', '11': 'Cádiz', '12': 'Castelló/Castellón',
  '13': 'Ciudad Real', '14': 'Córdoba', '15': 'A Coruña', '16': 'Cuenca', '17': 'Girona', '18': 'Granada',
  '19': 'Guadalajara', '20': 'Gipuzkoa', '21': 'Huelva', '22': 'Huesca', '23': 'Jaén', '24': 'León', '25': 'Lleida',
  '26': 'La Rioja', '27': 'Lugo', '28': 'Madrid', '29': 'Málaga', '30': 'Murcia', '31': 'Navarra', '32': 'Ourense',
  '33': 'Asturias', '34': 'Palencia', '35': 'Las Palmas', '36': 'Pontevedra', '37': 'Salamanca',
  '38': 'Santa Cruz de Tenerife', '39': 'Cantabria', '40': 'Segovia', '41': 'Sevilla', '42': 'Soria', '43': 'Tarragona',
  '44': 'Teruel', '45': 'Toledo', '46': 'València/Valencia', '47': 'Valladolid', '48': 'Bizkaia', '49': 'Zamora',
  '50': 'Zaragoza', '51': 'Ceuta', '52': 'Melilla',
}

// ── utilidades ───────────────────────────────────────────────────────────────
const arg = f => { const i = process.argv.indexOf(f); return i >= 0 ? process.argv[i + 1] : null }

async function bajar(url, destino) {
  if (fs.existsSync(destino)) return destino
  process.stdout.write(`Bajando ${url} … `)
  const r = await fetch(url)
  if (!r.ok) { console.log(r.status); return null }
  fs.mkdirSync(path.dirname(destino), { recursive: true })
  fs.writeFileSync(destino, new Uint8Array(await r.arrayBuffer()))
  console.log('ok')
  return destino
}

async function callejeroMasReciente() {
  const a = new Date().getFullYear()
  for (const mmaaaa of [`07${a}`, `01${a}`, `07${a - 1}`, `01${a - 1}`]) {
    const f = await bajar(URL_CALLEJERO(mmaaaa), path.join(CACHE, `caj_esp_${mmaaaa}.zip`))
    if (f && fs.statSync(f).size > 1_000_000) return f
    if (f) fs.rmSync(f)
  }
  throw new Error('No encuentro el callejero del INE; bájalo a mano y pásalo con --callejero')
}

async function diccionarioMasReciente() {
  const a = new Date().getFullYear() % 100
  for (const aa of [a, a - 1].map(n => String(n).padStart(2, '0'))) {
    const f = await bajar(URL_DICCIONARIO(aa), path.join(CACHE, `diccionario${aa}.xlsx`))
    if (f && fs.statSync(f).size > 50_000) return f
    if (f) fs.rmSync(f)
  }
  throw new Error('No encuentro el diccionario de municipios del INE; pásalo con --diccionario')
}

const csv = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
const escribirCsv = (f, cab, filas) => fs.writeFileSync(f, `${[cab, ...filas].map(r => r.map(csv).join(',')).join('\n')}\n`, 'utf8')

// ── 1. Callejero del Censo Electoral: CP de cada tramo de calle ──────────────
function contarTramos(tram) {
  const cps = new Map()
  const dec = (a, b) => String.fromCharCode(...tram.subarray(a, b))
  let inicio = 0, tramos = 0
  for (let i = 0; i <= tram.length; i++) {
    if (i < tram.length && tram[i] !== 0x0a) continue
    if (i - inicio >= 47) {
      tramos++
      const ine = dec(inicio, inicio + 5), cp = dec(inicio + 42, inicio + 47)
      if (/^\d{5}$/.test(ine) && /^\d{5}$/.test(cp) && cp !== '00000') {
        let m = cps.get(cp); if (!m) { m = new Map(); cps.set(cp, m) }
        m.set(ine, (m.get(ine) ?? 0) + 1)
      }
    }
    inicio = i + 1
  }
  return { cps, tramos }
}

function depurar(cps) {
  const conCpPropio = new Set()
  for (const [cp, m] of cps) for (const ine of m.keys()) if (ine.slice(0, 2) === cp.slice(0, 2)) conCpPropio.add(ine)
  const out = new Map()
  let descartados = 0
  for (const cp of [...cps.keys()].sort()) {
    const m = cps.get(cp)
    const total = [...m.values()].reduce((a, b) => a + b, 0)
    const quedan = [...m]
      .filter(([, n]) => !(n <= RUIDO_TRAMOS && n / total < RUIDO_PCT))
      .filter(([ine, n]) => !(ine.slice(0, 2) !== cp.slice(0, 2) && n <= ERRATA_OTRA_PROVINCIA && conCpPropio.has(ine)))
      .sort((a, b) => b[1] - a[1])
    descartados += m.size - quedan.length
    if (quedan.length) out.set(cp, quedan)
  }
  return { cps: out, descartados }
}

// ── 2. Relación de municipios del INE: nombres oficiales ─────────────────────
function nombreNatural(nombre) {
  return nombre.split('/').map(parte => {
    const m = parte.trim().match(/^(.*),\s*(La|Las|El|Los|Lo|A|O|As|Os|L'|Les|Els|Es|Sa|Ses|Na|Era|Eth|Er)$/i)
    if (!m) return parte.trim()
    const art = m[2].charAt(0).toUpperCase() + m[2].slice(1)
    return art.endsWith("'") ? `${art}${m[1]}` : `${art} ${m[1]}`
  }).join('/')
}

function leerDiccionario(xlsx) {
  const z = unzipSync(xlsx, { filter: f => f.name === 'xl/sharedStrings.xml' || f.name === 'xl/worksheets/sheet1.xml' })
  const des = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  const comp = [...strFromU8(z['xl/sharedStrings.xml']).matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map(m => des([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(t => t[1]).join('')))
  const out = {}
  for (const fila of strFromU8(z['xl/worksheets/sheet1.xml']).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const c = {}
    for (const x of fila[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = x[3]?.match(/<v>([^<]*)<\/v>/)?.[1] ?? x[3]?.match(/<t[^>]*>([^<]*)<\/t>/)?.[1]
      if (v !== undefined) c[x[1]] = / t="s"/.test(x[2]) ? comp[Number(v)] : des(v)
    }
    if (/^\d+$/.test(c.B ?? '') && /^\d+$/.test(c.C ?? '') && c.E) out[`${c.B.padStart(2, '0')}${c.C.padStart(3, '0')}`] = nombreNatural(c.E.trim())
  }
  return out
}

// ── 3. Áreas estimadas (Zenodo/CartoCiudad): centroide de cada CP ────────────
function utmALatLng(E, N, zona = 30) {
  const a = 6378137, f = 1 / 298.257222101, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2)
  const x = E - 500000
  const mu = N / k0 / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256))
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2))
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu)
  const C1 = ep2 * Math.cos(p1) ** 2, T1 = Math.tan(p1) ** 2
  const N1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2), R1 = a * (1 - e2) / (1 - e2 * Math.sin(p1) ** 2) ** 1.5
  const D = x / (N1 * k0)
  const lat = p1 - (N1 * Math.tan(p1) / R1) * (D ** 2 / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * ep2) * D ** 4 / 24
    + (61 + 90 * T1 + 298 * C1 + 45 * T1 ** 2 - 252 * ep2 - 3 * C1 ** 2) * D ** 6 / 720)
  const lng = (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * ep2 + 24 * T1 ** 2) * D ** 5 / 120) / Math.cos(p1)
  return { lat: lat * 180 / Math.PI, lng: (zona * 6 - 183) + lng * 180 / Math.PI }
}

function anillosGpkg(blob) {
  const b = Buffer.from(blob.buffer, blob.byteOffset, blob.byteLength)
  let o = 8 + [0, 32, 48, 48, 64][(b[3] >> 1) & 7]
  const anillos = []
  const leer = () => {
    const le = b[o] === 1; o += 1
    const u32 = () => { const v = le ? b.readUInt32LE(o) : b.readUInt32BE(o); o += 4; return v }
    const f64 = () => { const v = le ? b.readDoubleLE(o) : b.readDoubleBE(o); o += 8; return v }
    const tipo = u32() % 1000
    if (tipo === 6) { const n = u32(); for (let i = 0; i < n; i++) leer(); return }
    if (tipo !== 3) throw new Error(`geometría de tipo ${tipo}`)
    const nr = u32()
    for (let r = 0; r < nr; r++) { const np = u32(); const pts = []; for (let p = 0; p < np; p++) pts.push([f64(), f64()]); anillos.push(pts) }
  }
  leer()
  return anillos
}

function centroide(anillos) {
  let A = 0, Cx = 0, Cy = 0
  for (const pts of anillos) for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], c = x0 * y1 - x1 * y0
    A += c; Cx += (x0 + x1) * c; Cy += (y0 + y1) * c
  }
  A /= 2
  return { x: Cx / (6 * A), y: Cy / (6 * A), area: Math.abs(A) }
}

function leerGpkg(ruta) {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
  const db = new DatabaseSync(ruta, { readOnly: true })
  const out = new Map()
  for (const r of db.prepare('select COD_POSTAL cp, geom from codigos_postales where COD_POSTAL is not null').iterate()) {
    const c = centroide(anillosGpkg(r.geom))
    const p = utmALatLng(c.x, c.y)
    out.set(r.cp, { lat: +p.lat.toFixed(5), lng: +p.lng.toFixed(5), km2: +(c.area / 1e6).toFixed(3) })
  }
  db.close()
  return out
}

// ── main ─────────────────────────────────────────────────────────────────────
const fCallejero = arg('--callejero') ?? await callejeroMasReciente()
const fDiccionario = arg('--diccionario') ?? await diccionarioMasReciente()
const fGpkg = arg('--gpkg') ?? await bajar(URL_GPKG, path.join(CACHE, 'codigos_postales_simplificado.gpkg'))

const zip = unzipSync(new Uint8Array(fs.readFileSync(fCallejero)), { filter: f => /(^|\/)TRAM\.[^/]+$/.test(f.name) })
const nombreTram = Object.keys(zip)[0]
const ref = nombreTram.match(/\.D(\d{2})(\d{2})(\d{2})\./)
const referencia = ref ? `20${ref[1]}-${ref[2]}-${ref[3]}` : 'desconocida'
const { cps: brutos, tramos } = contarTramos(zip[nombreTram])
const { cps, descartados } = depurar(brutos)
const nombres = leerDiccionario(new Uint8Array(fs.readFileSync(fDiccionario)))
const coords = fGpkg ? leerGpkg(fGpkg) : new Map()

fs.mkdirSync(DATOS, { recursive: true })
const filasCp = [], filasRel = [], porMunicipio = new Map()
for (const [cp, lista] of cps) {
  const total = lista.reduce((a, [, n]) => a + n, 0)
  const [principal] = lista[0]
  const c = coords.get(cp)
  filasCp.push([cp, cp.slice(0, 2), PROVINCIAS[cp.slice(0, 2)] ?? '', principal, nombres[principal] ?? '', lista.length, c?.lat ?? '', c?.lng ?? '', c?.km2 ?? ''])
  lista.forEach(([ine, n], i) => {
    filasRel.push([cp, ine, nombres[ine] ?? '', ine.slice(0, 2), PROVINCIAS[ine.slice(0, 2)] ?? '', n, (100 * n / total).toFixed(1), i === 0 ? 1 : 0])
    const m = porMunicipio.get(ine) ?? []; m.push(cp); porMunicipio.set(ine, m)
  })
}
escribirCsv(path.join(DATOS, 'codigos_postales.csv'),
  ['cp', 'cod_provincia', 'provincia', 'cod_ine_principal', 'municipio_principal', 'n_municipios', 'lat', 'lng', 'area_km2'], filasCp)
escribirCsv(path.join(DATOS, 'codigos_postales_municipios.csv'),
  ['cp', 'cod_ine', 'municipio', 'cod_provincia', 'provincia', 'tramos', 'pct_tramos', 'principal'], filasRel)
escribirCsv(path.join(DATOS, 'municipios.csv'),
  ['cod_ine', 'municipio', 'cod_provincia', 'provincia', 'n_cps', 'cps'],
  [...porMunicipio].sort().map(([ine, l]) => [ine, nombres[ine] ?? '', ine.slice(0, 2), PROVINCIAS[ine.slice(0, 2)] ?? '', l.length, l.sort().join(' ')]))

const enAmbos = [...cps.keys()].filter(cp => coords.has(cp)).length
const soloZenodo = [...coords.keys()].filter(cp => !cps.has(cp)).sort()
const fuentes = {
  generado: new Date().toISOString().slice(0, 10),
  callejero_ine: { fichero: path.basename(fCallejero), referencia, tramos },
  diccionario_ine: path.basename(fDiccionario),
  areas_zenodo: fGpkg ? path.basename(fGpkg) : null,
  resumen: {
    cps: cps.size, municipios: porMunicipio.size, cps_compartidos: [...cps.values()].filter(l => l.length > 1).length,
    apariciones_descartadas: descartados, cps_con_coordenadas: enAmbos, cps_solo_en_zenodo: soloZenodo.length,
  },
  cps_solo_en_zenodo: soloZenodo,
}
fs.writeFileSync(path.join(DATOS, 'fuentes.json'), `${JSON.stringify(fuentes, null, 2)}\n`)
console.log(JSON.stringify(fuentes.resumen, null, 2))
