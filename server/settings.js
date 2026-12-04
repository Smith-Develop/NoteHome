import { db } from './db.js'

// Ajustes de la plataforma (web pública, SEO, precios) que el superadmin
// cambia desde /admin. Cada clave guarda un objeto JSON.
db.exec(`CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
)`)

const readRow = db.prepare('SELECT value FROM settings WHERE key = ?')
const writeRow = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')

export function getSetting(key, defaults = {}) {
  const row = readRow.get(key)
  let stored = {}
  try {
    stored = row ? JSON.parse(row.value) : {}
  } catch {
    stored = {}
  }
  return { ...defaults, ...stored }
}

export function saveSetting(key, value) {
  writeRow.run(key, JSON.stringify(value))
}
