import zlib from 'node:zlib'
import { parquetReadObjects } from 'hyparquet'
import { decompress as zstd } from 'fzstd'
import { db, nowIso } from './db.js'
import { getSetting, saveSetting } from './settings.js'
import { dictionaryCategory } from './shopping.js'

// Precios de supermercados para la lista de la compra.
// Fuente: OpenCesta (https://github.com/ruvelro/opencesta), dataset abierto con
// licencia ODbL que se publica cada día. Aquí solo se descarga una vez al día
// su último paquete de precios; no se consulta ninguna web de supermercado.

export const SOURCE = {
  name: 'OpenCesta',
  url: 'https://github.com/ruvelro/opencesta',
  license: 'ODbL',
}
export const CHAINS = {
  mercadona: { label: 'Mercadona' },
  dia: { label: 'Dia' },
  ahorramas: { label: 'Ahorramas' },
}
const RELEASES_URL = 'https://api.github.com/repos/ruvelro/opencesta/releases?per_page=10'
const USER_AGENT = 'PanelHogar/1.0 (+https://github.com/Smith-Develop/NoteHome)'
const MAX_DOWNLOAD = 60 * 1024 * 1024

db.exec(`CREATE TABLE IF NOT EXISTS market_prices (
  chain TEXT NOT NULL,
  zone TEXT NOT NULL,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  tokens TEXT NOT NULL,
  price REAL NOT NULL,
  ref_price REAL,
  ref_format TEXT,
  is_pack INTEGER NOT NULL DEFAULT 0,
  discounted INTEGER NOT NULL DEFAULT 0,
  url TEXT,
  thumb TEXT,
  captured_at TEXT NOT NULL,
  PRIMARY KEY (chain, zone, sku)
);
CREATE TABLE IF NOT EXISTS price_picks (
  household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  chain TEXT NOT NULL,
  sku TEXT NOT NULL,
  PRIMARY KEY (household_id, item_key, chain)
);`)
// Precios que la casa paga de verdad en la tienda (modo «De compras»). Solo
// los usa esa casa; mandan sobre el precio online durante 60 días.
db.exec(`CREATE TABLE IF NOT EXISTS observed_prices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  store TEXT NOT NULL,
  item_key TEXT NOT NULL,
  name TEXT NOT NULL,
  price REAL NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_observed_lookup ON observed_prices(household_id, store, item_key, created_at);`)
try {
  // Pasillo de la app (frutas, lácteos…) de cada producto, para explorar las tiendas.
  db.exec('ALTER TABLE market_prices ADD COLUMN cat TEXT')
} catch {
  /* la columna ya existe */
}

/* ---------------- texto ---------------- */

const STOP = new Set(['de', 'la', 'el', 'con', 'en', 'y', 'sin', 'para', 'al', 'a', 'los', 'las', 'del', 'un', 'una', 'x', 'pack'])
// Marcas blancas: no cuentan como «palabras de más» al elegir el producto más genérico.
const HOUSE = new Set(['hacendado', 'deliplus', 'bosque', 'verde', 'dia', 'lactea', 'molino', 'alipende', 'bodyplus', 'lanta', 'nuestra', 'alacena', 'compy'])
// Variantes poco habituales que no deben salir por defecto para algo genérico.
const UNUSUAL = new Set(['codorniz', 'orujo', 'macho', 'destilada', 'humedo', 'soluble', 'polvo', 'cocido'])

export const normText = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
// Singular aproximado: «tomates» → «tomat», «tomate» → «tomate»… basta con que
// los dos lados se recorten igual.
const stem = (w) => (w.length > 4 && w.endsWith('es') && !/[aeiou]es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w)
export const tokens = (s) =>
  normText(s)
    .split(' ')
    .filter((w) => w && !STOP.has(w) && !/^\d/.test(w))
    .map(stem)
export const itemKey = (name) => tokens(name).join(' ')
// Pasillo por las primeras palabras («Yogur de fresa» es lácteo, no fruta) y, si no, por el nombre entero.
export const productCategory = (name) =>
  dictionaryCategory(String(name).split(/\s+/).slice(0, 2).join(' ')) || dictionaryCategory(name) || 'otros'

/* ---------------- datos en memoria ---------------- */

const cache = new Map() // "cadena/zona" → filas con tokens
function rowsFor(chain, zone) {
  const key = `${chain}/${zone}`
  if (!cache.has(key)) {
    cache.set(
      key,
      db
        .prepare('SELECT * FROM market_prices WHERE chain = ? AND zone = ?')
        .all(chain, zone)
        .map((r) => ({ ...r, t: r.tokens.split(' ') })),
    )
  }
  return cache.get(key)
}

// Guarda los precios de una cadena y zona, sustituyendo los anteriores.
export function storeRows(chain, zone, rows) {
  const insert = db.prepare(
    `INSERT INTO market_prices (chain, zone, sku, name, tokens, price, ref_price, ref_format, is_pack, discounted, url, thumb, captured_at, cat)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  db.exec('BEGIN')
  try {
    db.prepare('DELETE FROM market_prices WHERE chain = ? AND zone = ?').run(chain, zone)
    let n = 0
    for (const r of rows) {
      const price = Number(r.unit_price)
      if (!r.sku || !r.display_name || !(price > 0)) continue
      insert.run(
        chain,
        zone,
        String(r.sku),
        String(r.display_name),
        tokens(r.display_name).join(' '),
        price,
        Number(r.reference_price) > 0 ? Number(r.reference_price) : null,
        r.reference_format ? String(r.reference_format) : null,
        r.is_pack ? 1 : 0,
        r.is_discounted ? 1 : 0,
        typeof r.url === 'string' && /^https:\/\//.test(r.url) ? r.url : null,
        typeof r.thumbnail === 'string' && /^https:\/\//.test(r.thumbnail) ? r.thumbnail : null,
        String(r.captured_at || '').slice(0, 10),
        productCategory(r.display_name),
      )
      n++
    }
    db.exec('COMMIT')
    cache.delete(`${chain}/${zone}`)
    return n
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

/* ---------------- emparejar y calcular ---------------- */

// Candidatos para lo que se ha escrito, del más parecido y barato al menos.
// Se exige que el producto empiece por la misma palabra («leche…»), para no
// confundir «plátano» con «barritas de plátano».
export function candidates(chain, zone, name, limit = 8) {
  // La marca blanca de otra cadena no se busca («Leche entera Hacendado» en Dia
  // es «leche entera»), y si no hay nada se van quitando palabras del final.
  let want = tokens(name).filter((w, i) => i === 0 || !HOUSE.has(w))
  if (!want.length) return []
  const has = (t, w) => t.some((x) => x === w || (w.length >= 4 && x.startsWith(w)))
  const rows = rowsFor(chain, zone)
  let list = []
  for (;;) {
    list = rows.filter((p) => p.t[0] === want[0] && want.every((w) => has(p.t, w)))
    if (list.length || want.length <= 2) break
    want = want.slice(0, -1)
  }
  if (!list.length) return []
  const extra = (p) => p.t.filter((x) => !want.some((w) => x === w || x.startsWith(w)) && !HOUSE.has(x)).length
  // Se compara dentro del formato más habitual (€/kg, €/L…), sin packs si hay otra opción.
  const fmt = (p) => String(p.ref_format || 'ud')
  const counts = {}
  for (const p of list) counts[fmt(p)] = (counts[fmt(p)] || 0) + 1
  const main = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]
  const singles = list.filter((p) => !p.is_pack)
  if (singles.length) list = singles
  const unit = (p) => p.ref_price ?? p.price
  const unusual = (p) => (p.t.some((x) => UNUSUAL.has(x) && !want.includes(x)) ? 1 : 0)
  // Formato de casa: entre 200 g/ml y 2 kg/L. Una garrafa de 5 L sale más barata
  // por litro, pero no es lo que se compara cuando alguien apunta «aceite».
  const oddSize = (p) => {
    if (!p.ref_price || !['kg', 'l'].includes(fmt(p).toLowerCase())) return 0
    const size = p.price / p.ref_price
    return size > 2.2 || size < 0.2 ? 1 : 0
  }
  return list
    .sort((a, b) => (fmt(a) === main ? 0 : 1) - (fmt(b) === main ? 0 : 1) || oddSize(a) - oddSize(b) || unusual(a) - unusual(b) || extra(a) - extra(b) || unit(a) - unit(b))
    .slice(0, limit)
}

const AISLES = ['frutas', 'verduras', 'lacteos', 'panaderia', 'carnes', 'despensa', 'congelados', 'bebidas', 'higiene', 'limpieza', 'bebe', 'mascotas', 'otros']
// Búsqueda para sugerir mientras se escribe y para explorar una tienda.
// La última palabra vale a medio escribir («lech» → leche).
export function searchProducts(chains, zones, { q = '', cat = '', offers = false, limit = 8, offset = 0 } = {}) {
  const words = tokens(q)
  const raw = normText(q).split(' ').filter(Boolean)
  const last = raw[raw.length - 1] || ''
  const match = (p) =>
    words.every((w, i) => p.t.some((x) => x === w || x.startsWith(i === words.length - 1 ? normText(last).slice(0, Math.max(2, last.length)) : w)))
  let list = []
  for (const chain of chains) {
    for (const p of rowsFor(chain, zones[chain])) {
      if (cat && p.cat !== cat) continue
      if (offers && !p.discounted) continue
      if (words.length && !match(p)) continue
      list.push(p)
    }
  }
  const head = (p) => (words.length && p.t[0] && p.t[0].startsWith(words[0].slice(0, 3)) ? 0 : 1)
  // A medio escribir, la palabra más corta que encaja («lech» → leche antes que lechuga).
  const near = (p) => (words.length === 1 && p.t[0] ? Math.abs(p.t[0].length - words[0].length) : 0)
  const size = (p) => p.t.length
  if (!words.length) {
    // Sin búsqueda: como en el súper, pasillo a pasillo y por nombre.
    const aisle = (p) => (AISLES.includes(p.cat) ? AISLES.indexOf(p.cat) : AISLES.length)
    list.sort((a, b) => aisle(a) - aisle(b) || a.name.localeCompare(b.name, 'es'))
  } else list.sort((a, b) => head(a) - head(b) || near(a) - near(b) || size(a) - size(b) || (a.ref_price ?? a.price) - (b.ref_price ?? b.price))
  return { items: list.slice(offset, offset + limit), total: list.length }
}

const BASE_UNITS = { kg: ['kg', 1], g: ['kg', 0.001], L: ['l', 1], ml: ['l', 0.001] }
const round2 = (n) => Math.round(n * 100) / 100
// Lo que costaría la cantidad apuntada: por peso o volumen si se puede, si no por unidades.
export function costFor(product, qty = 1, unit = 'ud') {
  const q = Number(qty) > 0 ? Number(qty) : 1
  const base = BASE_UNITS[unit]
  if (base && product.ref_price && String(product.ref_format || '').toLowerCase() === base[0]) return round2(q * base[1] * product.ref_price)
  // «2 leche» son dos envases, pero «6 plátanos» o «12 huevos» suelen ser un
  // solo paquete o una bolsa: a partir de 5 unidades se cuenta un envase.
  // shortcut: aproximación sin peso por pieza; afinar si hay datos de tamaño.
  // Lo que se vende por pieza («Plátano de Canarias, pieza») sí se multiplica.
  const perPiece = /\b(pieza|unidad)\b/.test(normText(product.name) + ' ' + normText(product.url))
  return round2((q <= 4 || perPiece ? q : 1) * product.price)
}

const publicProduct = (p, qty, unit) => ({
  chain: p.chain,
  cat: p.cat || 'otros',
  sku: p.sku,
  name: p.name,
  price: p.price,
  refPrice: p.ref_price,
  refFormat: p.ref_format,
  discounted: Boolean(p.discounted),
  url: p.url,
  thumb: p.thumb,
  cost: costFor(p, qty, unit),
})

// La combinación de como mucho `maxStores` supermercados que sale más barata.
// Primero se busca tener precio para el mayor número de productos y, a
// igualdad, el menor total.
export function bestPlan(items, chains, maxStores = chains.length) {
  const combos = []
  const walk = (start, picked) => {
    if (picked.length) combos.push([...picked])
    if (picked.length === maxStores) return
    for (let i = start; i < chains.length; i++) walk(i + 1, [...picked, chains[i]])
  }
  walk(0, [])
  const evaluate = (combo) => {
    let total = 0
    let missing = 0
    const assignment = {}
    for (const item of items) {
      let best = null
      for (const chain of combo) {
        const offer = item.offers[chain]
        if (offer && (!best || offer.cost < best.cost)) best = { chain, cost: offer.cost }
      }
      if (best) {
        total += best.cost
        assignment[item.id] = best.chain
      } else missing++
    }
    return { chains: combo, total: round2(total), missing, assignment }
  }
  const results = combos.map(evaluate)
  const byQuality = (a, b) => a.missing - b.missing || a.total - b.total || a.chains.length - b.chains.length
  const singles = results.filter((r) => r.chains.length === 1).sort(byQuality)
  const best = [...results].sort(byQuality)[0] || null
  return { best, singles }
}

/* ---------------- precios pagados ---------------- */

const OBSERVED_DAYS = 60
// «Mercadona» → mercadona; cualquier otra tienda → «tienda:lidl».
export function storeKey(store) {
  const s = normText(store)
  const chain = Object.entries(CHAINS).find(([id, c]) => id === s || normText(c.label) === s)
  return chain ? chain[0] : s ? 'tienda:' + s : ''
}
export function recordObservedPrice({ householdId, store, name, price }) {
  const key = storeKey(store)
  const k = itemKey(name)
  const value = Math.round(Number(price) * 100) / 100
  if (!key || !k || !(value > 0 && value < 1000)) return false
  db.prepare('INSERT INTO observed_prices (household_id, store, item_key, name, price, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(householdId, key, k, String(name).slice(0, 120), value, nowIso())
  return true
}
export function observedPrice(householdId, store, name) {
  const since = new Date(Date.now() - OBSERVED_DAYS * 86400_000).toISOString()
  return db
    .prepare('SELECT price, created_at FROM observed_prices WHERE household_id = ? AND store = ? AND item_key = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 1')
    .get(householdId, storeKey(store), itemKey(name), since) || null
}

/* ---------------- ajustes del hogar ---------------- */

// Mercadona cambia precios por zona; OpenCesta publica cuatro. Se elige la más
// cercana por la provincia del código postal.
export function zonesForPostalCode(postalCode) {
  const p = String(postalCode || '').slice(0, 2)
  const mercadona = ['08', '17', '25', '43'].includes(p) ? 'bcn1' : ['46', '12'].includes(p) ? 'vlc1' : ['03', '30'].includes(p) ? 'alc1' : 'mad1'
  return { mercadona, dia: 'es-default', ahorramas: 'madrid' }
}
const AHORRAMAS_AREA = ['28', '19', '45']

export function householdPriceSettings(householdId) {
  const s = getSetting('prices:' + householdId, { postalCode: '', chains: null })
  const chains = Array.isArray(s.chains)
    ? s.chains.filter((c) => CHAINS[c])
    : ['mercadona', 'dia', ...(AHORRAMAS_AREA.includes(String(s.postalCode).slice(0, 2)) ? ['ahorramas'] : [])]
  return { postalCode: s.postalCode || '', chains, zones: zonesForPostalCode(s.postalCode) }
}

/* ---------------- importación diaria ---------------- */

// Lector mínimo de .tar (cabeceras de 512 bytes, nombres largos PAX y GNU).
export function* untar(buf) {
  let off = 0
  let longName = null
  const str = (a, b) => buf.toString('utf8', off + a, off + b).replace(/\0[\s\S]*$/, '')
  while (off + 512 <= buf.length) {
    if (buf.subarray(off, off + 512).every((b) => b === 0)) break
    let name = str(0, 100)
    const prefix = str(345, 500)
    if (prefix) name = prefix + '/' + name
    const size = parseInt(str(124, 136).trim() || '0', 8)
    const type = String.fromCharCode(buf[off + 156] || 48)
    const data = buf.subarray(off + 512, off + 512 + size)
    off += 512 + Math.ceil(size / 512) * 512
    if (type === 'x') {
      const m = data.toString('utf8').match(/\d+ path=([^\n]*)\n/)
      if (m) longName = m[1]
    } else if (type === 'L') {
      longName = data.toString('utf8').replace(/\0[\s\S]*$/, '')
    } else {
      if (type === '0' || type === '\0') yield { name: longName || name, data }
      longName = null
    }
  }
}

const COLUMNS = ['sku', 'display_name', 'unit_price', 'reference_price', 'reference_format', 'is_pack', 'is_discounted', 'url', 'thumbnail', 'captured_at']
async function readParquet(data) {
  const file = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
  return parquetReadObjects({ file, columns: COLUMNS, compressors: { ZSTD: (input) => zstd(input) } })
}

export const marketStatus = () => getSetting('market', { tag: '', importedAt: '', capturedAt: '', counts: {}, error: '' })

let importing = null
export function importPrices({ force = false } = {}) {
  if (importing) return importing
  importing = (async () => {
    const status = marketStatus()
    try {
      const res = await fetch(RELEASES_URL, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(20_000) })
      if (!res.ok) throw new Error(`GitHub respondió ${res.status}`)
      const release = (await res.json()).find((r) => /^prices-/.test(r.tag_name) && r.assets?.some((a) => a.name === 'prices.tar.gz'))
      if (!release) throw new Error('No hay ningún paquete de precios publicado.')
      if (!force && release.tag_name === status.tag) return { ...status, unchanged: true }
      const asset = release.assets.find((a) => a.name === 'prices.tar.gz')
      if (asset.size > MAX_DOWNLOAD) throw new Error('El paquete de precios es demasiado grande.')
      const dl = await fetch(asset.browser_download_url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(120_000) })
      if (!dl.ok) throw new Error(`La descarga respondió ${dl.status}`)
      const tar = zlib.gunzipSync(Buffer.from(await dl.arrayBuffer()), { maxOutputLength: MAX_DOWNLOAD * 4 })
      const counts = {}
      let capturedAt = ''
      for (const entry of untar(tar)) {
        const m = entry.name.match(/chain=([a-z0-9-]+)\/zone=([a-z0-9-]+)\/date=(\d{4}-\d{2}-\d{2})\/prices\.parquet$/)
        if (!m || !CHAINS[m[1]]) continue
        counts[`${m[1]}/${m[2]}`] = storeRows(m[1], m[2], await readParquet(entry.data))
        if (m[3] > capturedAt) capturedAt = m[3]
      }
      if (!Object.keys(counts).length) throw new Error('El paquete no traía precios de Mercadona, Dia ni Ahorramas.')
      const next = { tag: release.tag_name, importedAt: nowIso(), capturedAt, counts, error: '' }
      saveSetting('market', next)
      console.log(`[precios] importados ${release.tag_name}:`, counts)
      return next
    } catch (error) {
      console.error('[precios] no se pudo importar', error.message)
      saveSetting('market', { ...status, error: error.message, failedAt: nowIso() })
      throw error
    } finally {
      importing = null
    }
  })()
  return importing
}

// Al arrancar y cada 3 horas: si hay un paquete nuevo (sale una vez al día), se importa.
export function schedulePriceImports() {
  const missing = db.prepare('SELECT rowid AS id, name FROM market_prices WHERE cat IS NULL').all()
  if (missing.length) {
    const set = db.prepare('UPDATE market_prices SET cat = ? WHERE rowid = ?')
    db.exec('BEGIN')
    for (const r of missing) set.run(productCategory(r.name), r.id)
    db.exec('COMMIT')
    cache.clear()
  }
  if (process.env.PRICES_IMPORT === 'off') return
  const run = () => importPrices().catch(() => {})
  setTimeout(run, 15_000).unref()
  setInterval(run, 3 * 3600_000).unref()
}

/* ---------------- rutas ---------------- */

export function registerPriceRoutes(app, { auth, adminAuth, broadcast, clean }) {
  const pendingItems = (householdId) =>
    db.prepare("SELECT id, household_id, name, qty, unit, category, stores FROM shopping_items WHERE household_id = ? AND status = 'pending' ORDER BY created_at ASC").all(householdId)
  const picksFor = (householdId) => {
    const map = new Map()
    for (const p of db.prepare('SELECT * FROM price_picks WHERE household_id = ?').all(householdId)) map.set(`${p.item_key}|${p.chain}`, p.sku)
    return map
  }
  const offerFor = (settings, picks, chain, item) => {
    const zone = settings.zones[chain]
    const pickedSku = picks.get(`${itemKey(item.name)}|${chain}`)
    if (pickedSku === '-') return { none: true }
    const product = (pickedSku && rowsFor(chain, zone).find((p) => p.sku === pickedSku)) || candidates(chain, zone, item.name, 1)[0]
    if (!product) return null
    const offer = { ...publicProduct(product, item.qty, item.unit), picked: Boolean(pickedSku) }
    // El precio que pagasteis en esa tienda manda sobre el de la web.
    const seen = observedPrice(item.household_id, chain, item.name)
    if (seen) Object.assign(offer, { price: seen.price, cost: Math.round(seen.price * (Number(item.qty) > 4 ? 1 : Number(item.qty) || 1) * 100) / 100, observed: true })
    return offer
  }
  const meta = () => {
    const s = marketStatus()
    return { source: SOURCE, capturedAt: s.capturedAt, importedAt: s.importedAt, available: Object.keys(s.counts || {}).length > 0 }
  }

  app.get('/api/prices/plan', auth, (req, res) => {
    const settings = householdPriceSettings(req.household.id)
    const picks = picksFor(req.household.id)
    const items = pendingItems(req.household.id).map((item) => {
      const offers = {}
      for (const chain of settings.chains) {
        const offer = offerFor(settings, picks, chain, item)
        if (offer && !offer.none) offers[chain] = offer
      }
      return { id: item.id, name: item.name, qty: item.qty, unit: item.unit, offers }
    })
    // Se reparte entre todas las tiendas elegidas: cada producto donde sale más barato.
    const plan = bestPlan(items, settings.chains, settings.chains.length)
    res.json({ ...meta(), settings, chains: CHAINS, items, ...plan })
  })

  app.get('/api/prices/search', auth, (req, res) => {
    const settings = householdPriceSettings(req.household.id)
    const chain = String(req.query.chain || '')
    const chains = CHAINS[chain] ? [chain] : settings.chains
    const limit = Math.min(48, Math.max(1, Number(req.query.limit) || 8))
    const offset = Math.max(0, Number(req.query.offset) || 0)
    const { items, total } = searchProducts(chains, settings.zones, {
      q: clean(req.query.q, 80),
      cat: clean(req.query.cat, 40),
      offers: req.query.offers === '1',
      limit,
      offset,
    })
    res.json({ ...meta(), items: items.map((p) => publicProduct(p, 1, 'ud')), total, hasMore: offset + items.length < total })
  })

  // Modo «De compras»: lo pendiente con el precio de referencia en esa tienda.
  // Primero lo apuntado para esa tienda (o sin tienda) y después el resto,
  // cada grupo por el orden de los pasillos de la casa.
  app.get('/api/prices/session', auth, (req, res) => {
    const store = clean(req.query.store, 60)
    if (!store) return res.status(400).json({ error: 'Elige la tienda.' })
    const settings = householdPriceSettings(req.household.id)
    const picks = picksFor(req.household.id)
    const chain = storeKey(store)
    const aisles = db.prepare("SELECT slug FROM categories WHERE household_id = ? AND kind = 'shop' ORDER BY position ASC").all(req.household.id).map((c) => c.slug)
    const aisle = (cat) => (aisles.includes(cat) ? aisles.indexOf(cat) : aisles.length)
    const label = CHAINS[chain]?.label || store
    const items = pendingItems(req.household.id).map((item) => {
      let stores = []
      try { stores = JSON.parse(item.stores || '[]') } catch { stores = [] }
      const here = !stores.length || stores.some((s) => storeKey(s) === chain)
      const offer = CHAINS[chain] ? offerFor({ ...settings, zones: settings.zones }, picks, chain, item) : null
      const seen = observedPrice(req.household.id, store, item.name)
      return {
        id: item.id,
        name: item.name,
        qty: item.qty,
        unit: item.unit,
        category: item.category,
        here,
        stores,
        product: offer && !offer.none ? { name: offer.name, thumb: offer.thumb, refPrice: offer.refPrice, refFormat: offer.refFormat } : null,
        price: seen ? seen.price : offer && !offer.none ? offer.price : null,
        priceSource: seen ? 'paid' : offer && !offer.none ? 'online' : null,
      }
    })
    items.sort((a, b) => (a.here ? 0 : 1) - (b.here ? 0 : 1) || aisle(a.category) - aisle(b.category) || a.name.localeCompare(b.name, 'es'))
    res.json({ store: label, chain: CHAINS[chain] ? chain : null, capturedAt: marketStatus().capturedAt, items })
  })

  app.get('/api/prices/options', auth, (req, res) => {
    const settings = householdPriceSettings(req.household.id)
    const chain = String(req.query.chain || '')
    if (!CHAINS[chain]) return res.status(400).json({ error: 'Supermercado no válido.' })
    const item = db.prepare('SELECT id, name, qty, unit FROM shopping_items WHERE id = ? AND household_id = ?').get(String(req.query.item || ''), req.household.id)
    if (!item) return res.status(404).json({ error: 'Ese producto ya no está en la lista.' })
    const q = clean(req.query.q, 80) || item.name
    res.json({ items: candidates(chain, settings.zones[chain], q, 12).map((p) => publicProduct(p, item.qty, item.unit)) })
  })

  // Elegir el producto concreto de una cadena para lo que se suele apuntar
  // («leche» → «Leche entera Hacendado»). «-» = no se compra ahí.
  app.put('/api/prices/pick', auth, (req, res) => {
    const chain = String(req.body?.chain || '')
    const name = clean(req.body?.name, 90)
    const sku = clean(req.body?.sku, 40)
    if (!CHAINS[chain] || !itemKey(name)) return res.status(400).json({ error: 'Faltan datos.' })
    if (sku) {
      db.prepare('INSERT INTO price_picks (household_id, item_key, chain, sku) VALUES (?, ?, ?, ?) ON CONFLICT(household_id, item_key, chain) DO UPDATE SET sku = excluded.sku').run(req.household.id, itemKey(name), chain, sku)
    } else {
      db.prepare('DELETE FROM price_picks WHERE household_id = ? AND item_key = ? AND chain = ?').run(req.household.id, itemKey(name), chain)
    }
    res.json({ ok: true })
  })

  app.put('/api/prices/settings', auth, (req, res) => {
    const postalCode = String(req.body?.postalCode || '').trim()
    if (postalCode && !/^\d{5}$/.test(postalCode)) return res.status(400).json({ error: 'El código postal tiene 5 cifras.' })
    const chains = Array.isArray(req.body?.chains) ? [...new Set(req.body.chains.map(String))].filter((c) => CHAINS[c]) : null
    if (chains && !chains.length) return res.status(400).json({ error: 'Elige al menos un supermercado.' })
    saveSetting('prices:' + req.household.id, { postalCode, chains })
    res.json({ ok: true, settings: householdPriceSettings(req.household.id) })
  })

  // Pone a cada producto pendiente el supermercado donde sale más barato.
  app.post('/api/prices/apply', auth, (req, res) => {
    const assignment = req.body?.assignment && typeof req.body.assignment === 'object' ? req.body.assignment : {}
    const update = db.prepare("UPDATE shopping_items SET store = ?, stores = ? WHERE id = ? AND household_id = ? AND status = 'pending'")
    const addStore = db.prepare('INSERT OR IGNORE INTO stores (household_id, name) VALUES (?, ?)')
    let n = 0
    for (const [id, chain] of Object.entries(assignment).slice(0, 300)) {
      if (!CHAINS[chain]) continue
      const label = CHAINS[chain].label
      n += update.run(label, JSON.stringify([label]), String(id), req.household.id).changes
      addStore.run(req.household.id, label)
    }
    broadcast(req.household.id)
    res.json({ ok: true, count: n })
  })

  app.get('/api/admin/prices', adminAuth, (_req, res) => res.json({ ...marketStatus(), source: SOURCE }))
  app.post('/api/admin/prices/import', adminAuth, async (_req, res) => {
    try {
      res.json(await importPrices({ force: true }))
    } catch (error) {
      res.status(502).json({ error: error.message })
    }
  })
}
