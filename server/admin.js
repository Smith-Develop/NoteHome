import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { db, uid, nowIso, hashPin, addMemberRow, generateHouseholdCode, addStarterContent } from './db.js'

// Credenciales del superadmin: configurables por entorno. Si no se cambian,
// se avisa en la consola de arranque (ver server/index.js).
const USER = process.env.SUPERADMIN_USER || 'admin'
const PASSWORD = process.env.SUPERADMIN_PASSWORD || 'admin'

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data')
const SECRET_FILE = path.join(DATA_DIR, 'superadmin.secret')

function getSecret() {
  if (process.env.SUPERADMIN_SECRET) return process.env.SUPERADMIN_SECRET
  try {
    const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim()
    if (existing) return existing
  } catch {
    /* se genera a continuación */
  }
  const secret = crypto.randomBytes(32).toString('hex')
  try {
    fs.writeFileSync(SECRET_FILE, secret, { mode: 0o600 })
  } catch {
    /* sin persistencia: se regenerará al reiniciar */
  }
  return secret
}

const SECRET = getSecret()

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url')
  return `${body}.${sig}`
}

function verify(token) {
  if (!token || typeof token !== 'string') return null
  const [body, sig] = token.split('.')
  if (!body || !sig) return null
  const expected = crypto.createHmac('sha256', SECRET).update(body).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString())
    if (payload.exp && Date.now() > payload.exp) return null
    return payload
  } catch {
    return null
  }
}

function adminAuth(req, res, next) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : String(req.query.token || '')
  const payload = verify(token)
  if (!payload || payload.role !== 'superadmin') {
    return res.status(401).json({ error: 'Acceso de superadmin no válido.' })
  }
  req.admin = payload
  next()
}

function householdRow(row) {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    createdAt: row.created_at,
    members: row.members,
    tasks: row.tasks,
    shopping: row.shopping,
    expenses: row.expenses,
    lastActivity: row.last_activity,
  }
}

const HOUSEHOLD_SELECT = `
  SELECT h.id, h.name, h.code, h.created_at,
    (SELECT COUNT(*) FROM members m WHERE m.household_id = h.id AND m.active = 1) AS members,
    (SELECT COUNT(*) FROM tasks t WHERE t.household_id = h.id AND t.archived = 0) AS tasks,
    (SELECT COUNT(*) FROM shopping_items s WHERE s.household_id = h.id AND s.status = 'pending') AS shopping,
    (SELECT COUNT(*) FROM expenses e WHERE e.household_id = h.id AND e.archived = 0) AS expenses,
    (SELECT MAX(a.created_at) FROM activity a WHERE a.household_id = h.id) AS last_activity
  FROM households h
`

// En producción no se permite entrar con la contraseña por defecto.
const DEFAULT_PASSWORD_BLOCKED = process.env.NODE_ENV === 'production' && PASSWORD === 'admin'

// Freno a ataques de fuerza bruta: 10 fallos desde la misma IP la bloquean 15 min.
// shortcut: contador en memoria; pasar a la base de datos si hay varias instancias.
const adminFails = new Map()

export function registerAdminRoutes(app) {
  app.post('/api/admin/login', (req, res) => {
    if (DEFAULT_PASSWORD_BLOCKED) {
      return res.status(503).json({
        error: 'El panel de superadmin está desactivado: define SUPERADMIN_PASSWORD (distinta de «admin») y reinicia.',
      })
    }
    const ip = req.ip || 'desconocida'
    const entry = adminFails.get(ip)
    if (entry && entry.until > Date.now()) {
      return res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos.' })
    }
    const user = String(req.body?.user || '').trim()
    const password = String(req.body?.password || '')
    if (user !== USER || password !== PASSWORD) {
      const next = { count: (entry?.until > Date.now() ? 0 : entry?.count || 0) + 1, until: 0 }
      if (next.count >= 10) next.until = Date.now() + 15 * 60_000
      adminFails.set(ip, next)
      return res.status(401).json({ error: 'Credenciales de superadmin incorrectas.' })
    }
    adminFails.delete(ip)
    res.json({ token: sign({ role: 'superadmin', exp: Date.now() + 12 * 3600_000 }) })
  })

  app.get('/api/admin/stats', adminAuth, (req, res) => {
    const daysAgo = (n) => new Date(Date.now() - n * 86400_000).toISOString()
    const stats = {
      households: db.prepare('SELECT COUNT(*) AS n FROM households').get().n,
      members: db.prepare('SELECT COUNT(*) AS n FROM members WHERE active = 1').get().n,
      tasks: db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE archived = 0').get().n,
      shopping: db.prepare("SELECT COUNT(*) AS n FROM shopping_items WHERE status = 'pending'").get().n,
      expenses: db.prepare('SELECT COUNT(*) AS n FROM expenses WHERE archived = 0').get().n,
      activity: db.prepare('SELECT COUNT(*) AS n FROM activity').get().n,
      households30d: db.prepare('SELECT COUNT(*) AS n FROM households WHERE created_at >= ?').get(daysAgo(30)).n,
      activity7d: db.prepare('SELECT COUNT(*) AS n FROM activity WHERE created_at >= ?').get(daysAgo(7)).n,
    }
    res.json(stats)
  })

  app.get('/api/admin/households', adminAuth, (req, res) => {
    const rows = db.prepare(HOUSEHOLD_SELECT + ' ORDER BY h.created_at DESC').all()
    res.json({ households: rows.map(householdRow) })
  })

  app.get('/api/admin/households/:id', adminAuth, (req, res) => {
    const household = db.prepare(HOUSEHOLD_SELECT + ' WHERE h.id = ?').get(req.params.id)
    if (!household) return res.status(404).json({ error: 'Hogar no encontrado.' })
    const members = db
      .prepare('SELECT id, name, role, color, active, created_at FROM members WHERE household_id = ? ORDER BY created_at ASC')
      .all(req.params.id)
      .map((m) => ({ id: m.id, name: m.name, role: m.role, color: m.color, active: Boolean(m.active), createdAt: m.created_at }))
    res.json({ household: householdRow(household), members })
  })

  app.post('/api/admin/households', adminAuth, (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 60)
    const memberName = String(req.body?.memberName || '').trim().slice(0, 40)
    const pin = String(req.body?.pin || '')
    const color = /^#[0-9a-fA-F]{6}$/.test(req.body?.color || '') ? req.body.color : '#2563EB'
    if (!name) return res.status(400).json({ error: 'Ponle nombre a la casa.' })
    if (!memberName) return res.status(400).json({ error: 'Escribe el nombre del administrador.' })
    if (!/^[0-9]{4,6}$/.test(pin)) return res.status(400).json({ error: 'El PIN debe tener entre 4 y 6 dígitos.' })

    let code = String(req.body?.code || '').trim().toUpperCase().slice(0, 6)
    if (!code) code = generateHouseholdCode()
    if (db.prepare('SELECT 1 FROM households WHERE code = ?').get(code)) {
      return res.status(409).json({ error: 'Ese código ya está en uso. Prueba con otro.' })
    }

    const householdId = uid()
    db.prepare('INSERT INTO households (id, name, code, created_at) VALUES (?, ?, ?, ?)').run(householdId, name, code, nowIso())
    const memberId = addMemberRow({ householdId, name: memberName, role: 'admin', pin, color })
    addStarterContent(householdId, memberId)
    res.status(201).json({ ok: true, id: householdId, code })
  })

  app.patch('/api/admin/households/:id', adminAuth, (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 60)
    if (!name) return res.status(400).json({ error: 'Ponle nombre a la casa.' })
    const household = db.prepare('SELECT id FROM households WHERE id = ?').get(req.params.id)
    if (!household) return res.status(404).json({ error: 'Hogar no encontrado.' })
    db.prepare('UPDATE households SET name = ? WHERE id = ?').run(name, req.params.id)
    res.json({ ok: true })
  })

  app.post('/api/admin/households/:id/members/:memberId/pin', adminAuth, (req, res) => {
    const pin = String(req.body?.pin || '')
    if (!/^[0-9]{4,6}$/.test(pin)) return res.status(400).json({ error: 'El PIN debe tener entre 4 y 6 dígitos.' })
    const member = db.prepare('SELECT id FROM members WHERE id = ? AND household_id = ?').get(req.params.memberId, req.params.id)
    if (!member) return res.status(404).json({ error: 'Esa persona no está en esa casa.' })
    const { hash, salt } = hashPin(pin)
    db.prepare('UPDATE members SET pin_hash = ?, pin_salt = ? WHERE id = ?').run(hash, salt, req.params.memberId)
    db.prepare('DELETE FROM sessions WHERE member_id = ?').run(req.params.memberId)
    res.json({ ok: true })
  })

  app.delete('/api/admin/households/:id', adminAuth, (req, res) => {
    const household = db.prepare('SELECT id, name FROM households WHERE id = ?').get(req.params.id)
    if (!household) return res.status(404).json({ error: 'Hogar no encontrado.' })
    db.prepare('DELETE FROM households WHERE id = ?').run(req.params.id)
    res.json({ ok: true, name: household.name })
  })
}

export const superAdminCredentials = { user: USER, password: PASSWORD }
