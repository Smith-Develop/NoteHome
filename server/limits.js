import { db } from './db.js'

// Contadores de intentos (PIN, superadmin, límites por IP) guardados en la
// base: un reinicio del servidor no los pone a cero.
db.exec(`CREATE TABLE IF NOT EXISTS limits (
  key TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  expires INTEGER NOT NULL
)`)

const getRow = db.prepare('SELECT data, expires FROM limits WHERE key = ?')
const putRow = db.prepare('INSERT INTO limits (key, data, expires) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, expires = excluded.expires')
const delRow = db.prepare('DELETE FROM limits WHERE key = ?')

// Mismo uso que un Map (get/set/delete) con valores JSON. Cada entrada se
// borra sola `keepMs` después de su último cambio.
export function limitStore(name, keepMs = 24 * 3600_000) {
  const k = (key) => `${name}:${key}`
  return {
    get(key) {
      const row = getRow.get(k(key))
      if (!row || row.expires < Date.now()) return undefined
      return JSON.parse(row.data)
    },
    set(key, value) {
      putRow.run(k(key), JSON.stringify(value), Date.now() + keepMs)
    },
    delete(key) {
      delRow.run(k(key))
    },
  }
}

setInterval(() => db.prepare('DELETE FROM limits WHERE expires < ?').run(Date.now()), 10 * 60_000).unref()
