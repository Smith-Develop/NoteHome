import fs from 'node:fs'
import path from 'node:path'
import { db, DATA_DIR } from './db.js'
import { sendOffsite } from './offsite.js'

// Copias de seguridad de la base SQLite dentro de DATA_DIR/backups.
// `VACUUM INTO` crea una copia coherente aunque la app esté en uso.
// Cada copia se sube además al almacenamiento externo si está configurado
// (variables BACKUP_S3_*, ver offsite.js), para no perderla con el servidor.
export const BACKUP_DIR = path.join(DATA_DIR, 'backups')
const KEEP = Math.max(3, Number(process.env.BACKUP_KEEP) || 30)
const DAILY_MS = 24 * 3600_000
const NAME_RE = /^notehome-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}(-[a-z-]+)?\.db$/

export function isBackupName(name) {
  return typeof name === 'string' && NAME_RE.test(name)
}

export function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return []
  return fs
    .readdirSync(BACKUP_DIR)
    .filter(isBackupName)
    .map((name) => {
      const stat = fs.statSync(path.join(BACKUP_DIR, name))
      return { name, size: stat.size, createdAt: stat.mtime.toISOString() }
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function createBackup(reason = 'diaria') {
  fs.mkdirSync(BACKUP_DIR, { recursive: true })
  const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-')
  const tag = String(reason).toLowerCase().replace(/[^a-z-]/g, '').slice(0, 30)
  const name = `notehome-${stamp}${tag ? '-' + tag : ''}.db`
  const file = path.join(BACKUP_DIR, name)
  // El nombre solo tiene letras, números y guiones: es seguro dentro de la consulta.
  db.exec(`VACUUM INTO '${file}'`)
  pruneBackups()
  void sendOffsite(`backups/${name}`, fs.readFileSync(file))
  return name
}

function pruneBackups() {
  for (const old of listBackups().slice(KEEP)) {
    fs.rmSync(path.join(BACKUP_DIR, old.name), { force: true })
  }
}

// Una copia al día: al arrancar, si la última tiene más de un día, y luego
// se comprueba cada hora.
export function scheduleDailyBackups() {
  const run = () => {
    try {
      const last = listBackups()[0]
      if (!last || Date.now() - new Date(last.createdAt).getTime() > DAILY_MS) {
        console.log(`[notehome] copia de seguridad creada: ${createBackup('diaria')}`)
      }
    } catch (error) {
      console.error('[notehome] no se pudo crear la copia de seguridad', error)
    }
  }
  run()
  setInterval(run, 3600_000).unref()
}
