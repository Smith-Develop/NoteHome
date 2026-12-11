import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { db, nowIso } from './db.js'

// Utilidades de la lista de la compra: cantidades, categoría automática y
// memoria de productos por hogar. El navegador usa el mismo diccionario
// (public/product-dictionary.json) para la vista previa al escribir.

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export const normName = (value) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

// Reglas del diccionario, de la más larga a la más corta: «leche de fórmula»
// (bebé) gana a «leche» (lácteos).
const RULES = (() => {
  const file = path.join(__dirname, '..', 'public', 'product-dictionary.json')
  const dict = JSON.parse(fs.readFileSync(file, 'utf8'))
  const rules = []
  for (const [category, words] of Object.entries(dict)) {
    if (!Array.isArray(words)) continue
    for (const word of words) rules.push([normName(word), category])
  }
  // Las palabras cortas («pan», «sal», «té») solo cuentan enteras.
  return rules
    .sort((a, b) => b[0].length - a[0].length)
    .map(([word, category]) => [new RegExp(word.length <= 3 ? `(^| )${word}(s|es)?( |$)` : `(^| )${word}`), category])
})()

export function dictionaryCategory(name) {
  const n = normName(name)
  for (const [re, category] of RULES) if (re.test(n)) return category
  return null
}

/* ---------- cantidades ---------- */

const UNIT_ALIASES = [
  [/^(kg|kgs|kilo|kilos)$/, 'kg'],
  [/^(g|gr|grs|gramo|gramos)$/, 'g'],
  [/^(l|lt|litro|litros)$/, 'L'],
  [/^(ml|mililitro|mililitros)$/, 'ml'],
  [/^(ud|uds|u|unidad|unidades)$/, 'ud'],
  [/^(paquete|paquetes|paq|pack|packs)$/, 'paquete'],
  [/^(lata|latas)$/, 'lata'],
  [/^(botella|botellas)$/, 'botella'],
  [/^(docena|docenas)$/, 'docena'],
  [/^(bolsa|bolsas)$/, 'bolsa'],
  [/^(caja|cajas)$/, 'caja'],
  [/^(bote|botes)$/, 'bote'],
]
export const UNITS = ['ud', 'kg', 'g', 'L', 'ml', 'paquete', 'lata', 'botella', 'docena', 'bolsa', 'caja', 'bote']

export function normUnit(value) {
  const u = normName(value).replace(/\.$/, '')
  if (!u) return 'ud'
  for (const [re, unit] of UNIT_ALIASES) if (re.test(u)) return unit
  return null
}

export function cleanQty(value, fallback = 1) {
  const n = Number(String(value ?? '').replace(',', '.'))
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.min(100000, Math.round(n * 100) / 100)
}

// Texto de cantidad antiguo («2 L», «1 paquete», «6») → { qty, unit }.
// Lo que no se entiende se devuelve en `rest` para no perderlo.
export function parseQuantityText(text) {
  const t = String(text || '').trim()
  if (!t) return { qty: 1, unit: 'ud', rest: '' }
  const m = t.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/)
  if (!m) return { qty: 1, unit: 'ud', rest: t }
  const unit = normUnit(m[2])
  if (unit) return { qty: cleanQty(m[1]), unit, rest: '' }
  return { qty: cleanQty(m[1]), unit: 'ud', rest: m[2].trim() }
}

// Texto libre de un producto («2 zanahorias», «1 kg de tomates», «leche x2»)
// → { name, qty, unit }, igual que la barra de la app.
export function parseItemText(raw) {
  let text = String(raw || '').trim().replace(/\s+/g, ' ')
  let qty = 1
  let unit = 'ud'
  let m = text.match(/^(\d+(?:[.,]\d+)?)\s*([a-záéíóúñ.]+)?\s+(?:de\s+)?(.+)$/i)
  if (m) {
    const parsedUnit = m[2] ? normUnit(m[2]) : 'ud'
    qty = cleanQty(m[1])
    if (parsedUnit) {
      unit = parsedUnit
      text = m[3]
    } else {
      text = text.replace(/^\d+(?:[.,]\d+)?\s*/, '')
    }
  } else if ((m = text.match(/^(.+?)\s*x\s*(\d+(?:[.,]\d+)?)$/i))) {
    text = m[1]
    qty = cleanQty(m[2])
  }
  const name = text.charAt(0).toUpperCase() + text.slice(1)
  return { name, qty, unit }
}

export function formatQuantity(qty, unit) {
  const n = Number(qty) || 1
  const shown = n.toLocaleString('es-ES', { maximumFractionDigits: 2 })
  if (!unit || unit === 'ud') return n === 1 ? '' : `${shown} ud`
  return `${shown} ${unit}`
}

/* ---------- memoria de productos del hogar ---------- */

export function productMemory(householdId, name) {
  return db.prepare('SELECT * FROM product_memory WHERE household_id = ? AND key = ?').get(householdId, normName(name)) || null
}

// Guarda la última categoría, tienda y cantidad usadas para un producto.
// `count` suma una vez más a «lo de siempre» (solo al añadirlo a la lista).
export function rememberProduct(householdId, { name, category, store = '', qty = 1, unit = 'ud' }, { count = false } = {}) {
  const key = normName(name)
  if (!key) return
  db.prepare(
    `INSERT INTO product_memory (household_id, key, name, category, store, qty, unit, times, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (household_id, key) DO UPDATE SET
       name = excluded.name, category = excluded.category, store = excluded.store,
       qty = excluded.qty, unit = excluded.unit,
       times = product_memory.times + ?, updated_at = excluded.updated_at`,
  ).run(householdId, key, name, category, store, qty, unit, count ? 1 : 0, nowIso(), count ? 1 : 0)
}

// Categoría para un producto nuevo: primero lo que recuerda el hogar, luego
// el diccionario; si la categoría ya no existe en el hogar, «otros».
export function guessCategory(householdId, name, slugs) {
  const remembered = productMemory(householdId, name)
  if (remembered && slugs.has(remembered.category)) return remembered.category
  const fromDictionary = dictionaryCategory(name)
  if (fromDictionary && slugs.has(fromDictionary)) return fromDictionary
  return 'otros'
}

export function householdMemory(householdId, limit = 400) {
  return db
    .prepare(
      `SELECT name, category, store, qty, unit, times FROM product_memory
       WHERE household_id = ? ORDER BY updated_at DESC LIMIT ?`,
    )
    .all(householdId, limit)
}

/* ---------- migraciones de datos (una sola vez) ---------- */

let beforeMigrating = null
export function runOnce(name, fn) {
  if (db.prepare('SELECT 1 FROM migrations WHERE name = ?').get(name)) return
  // Antes de la primera migración pendiente se guarda una copia de seguridad.
  if (beforeMigrating) {
    beforeMigrating()
    beforeMigrating = null
  }
  fn()
  db.prepare('INSERT INTO migrations (name, applied_at) VALUES (?, ?)').run(name, nowIso())
}

export function runShoppingMigrations({ defaultCategories, uid, onBeforeMigrating = null }) {
  beforeMigrating = onBeforeMigrating
  // Cantidades de texto → número y unidad, sin perder lo que no se entienda
  // (se añade a la nota del producto).
  runOnce('shopping-qty-v1', () => {
    const rows = db.prepare("SELECT id, quantity, note FROM shopping_items WHERE quantity <> ''").all()
    const update = db.prepare('UPDATE shopping_items SET qty = ?, unit = ?, note = ? WHERE id = ?')
    for (const row of rows) {
      const parsed = parseQuantityText(row.quantity)
      let note = row.note || ''
      if (parsed.rest && !note.includes(parsed.rest)) note = [parsed.rest, note].filter(Boolean).join(' · ').slice(0, 160)
      update.run(parsed.qty, parsed.unit, note, row.id)
    }
  })

  // Iconos y categorías nuevas (Congelados, Bebidas, Higiene, Mascotas) en los
  // hogares que ya existían, respetando las que el admin haya creado.
  runOnce('categories-emoji-v1', () => {
    const households = db.prepare('SELECT DISTINCT household_id FROM categories').all().map((r) => r.household_id)
    const setEmoji = db.prepare("UPDATE categories SET emoji = ?, position = ? WHERE household_id = ? AND kind = ? AND slug = ? AND emoji = ''")
    const insert = db.prepare('INSERT OR IGNORE INTO categories (id, household_id, kind, slug, label, emoji, position) VALUES (?, ?, ?, ?, ?, ?, ?)')
    for (const householdId of households) {
      for (const [kind, list] of Object.entries(defaultCategories)) {
        const labels = new Set(
          db.prepare('SELECT label FROM categories WHERE household_id = ? AND kind = ?').all(householdId, kind).map((r) => normName(r.label)),
        )
        list.forEach(([slug, label, emoji], position) => {
          const exists = db.prepare('SELECT 1 FROM categories WHERE household_id = ? AND kind = ? AND slug = ?').get(householdId, kind, slug)
          if (exists) setEmoji.run(emoji, position, householdId, kind, slug)
          else if (!labels.has(normName(label))) insert.run(uid(), householdId, kind, slug, label, emoji, position)
        })
      }
    }
  })

  // La memoria de productos empieza con lo que ya se ha comprado antes.
  runOnce('product-memory-v1', () => {
    const rows = db
      .prepare(
        `SELECT household_id, name, category, store, qty, unit, COUNT(*) AS times, MAX(created_at) AS last
         FROM shopping_items GROUP BY household_id, lower(name)`,
      )
      .all()
    const insert = db.prepare(
      `INSERT OR IGNORE INTO product_memory (household_id, key, name, category, store, qty, unit, times, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    for (const r of rows) insert.run(r.household_id, normName(r.name), r.name, r.category, r.store || '', r.qty || 1, r.unit || 'ud', r.times, r.last || nowIso())
  })
}
