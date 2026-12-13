import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

export const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data')
fs.mkdirSync(DATA_DIR, { recursive: true })

export const db = new DatabaseSync(path.join(DATA_DIR, 'notehome.db'))
db.exec('PRAGMA journal_mode = WAL;')
db.exec('PRAGMA foreign_keys = ON;')

db.exec(`
CREATE TABLE IF NOT EXISTS households (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  pin_hash TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#2563EB',
  avatar TEXT NOT NULL DEFAULT '',
  push_enabled INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  last_seen_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'casa',
  visibility TEXT NOT NULL DEFAULT 'all',
  recurrence TEXT NOT NULL DEFAULT 'none',
  interval_days INTEGER NOT NULL DEFAULT 1,
  weekday INTEGER NOT NULL DEFAULT -1,
  allow_notes INTEGER NOT NULL DEFAULT 0,
  multi_per_day INTEGER NOT NULL DEFAULT 0,
  due_date TEXT,
  assigned_to TEXT,
  created_by TEXT NOT NULL,
  completed_by TEXT,
  completed_at TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS task_members (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, member_id)
);

CREATE TABLE IF NOT EXISTS completions (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  due_before TEXT,
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS shopping_items (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  quantity TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'otros',
  store TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  priority INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  added_by TEXT NOT NULL,
  bought_by TEXT,
  bought_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activity (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL,
  type TEXT NOT NULL,
  entity_id TEXT,
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  total REAL NOT NULL DEFAULT 0,
  recurring INTEGER NOT NULL DEFAULT 0,
  cycle_label TEXT NOT NULL DEFAULT '',
  split_mode TEXT NOT NULL DEFAULT 'percent',
  visibility TEXT NOT NULL DEFAULT 'all',
  created_by TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expense_splits (
  expense_id TEXT NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  value REAL NOT NULL DEFAULT 0,
  paid INTEGER NOT NULL DEFAULT 0,
  paid_at TEXT,
  PRIMARY KEY (expense_id, member_id)
);

-- Categorías propias de cada hogar (tareas y compras), editables por los admins.
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  slug TEXT NOT NULL,
  label TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  UNIQUE (household_id, kind, slug)
);

-- Lo que el hogar recuerda de cada producto (categoría, tienda, cantidad y
-- cuántas veces se ha añadido) para rellenarlo solo la próxima vez.
CREATE TABLE IF NOT EXISTS product_memory (
  household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'otros',
  store TEXT NOT NULL DEFAULT '',
  qty REAL NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'ud',
  times INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (household_id, key)
);

-- Agenda familiar. member_ids: para quién es (JSON; vacío = toda la casa).
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL DEFAULT '',
  repeat TEXT NOT NULL DEFAULT 'none',
  member_ids TEXT NOT NULL DEFAULT '[]',
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_household ON events(household_id, date);

-- Menú semanal: un plato por día y comida, con sus ingredientes (JSON).
CREATE TABLE IF NOT EXISTS meals (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  slot TEXT NOT NULL,
  title TEXT NOT NULL,
  ingredients TEXT NOT NULL DEFAULT '[]',
  created_by TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE (household_id, date, slot)
);

-- Gastos fijos: plantillas que crean un gasto normal cada mes (o cada N meses).
CREATE TABLE IF NOT EXISTS fixed_expenses (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  total REAL NOT NULL DEFAULT 0,
  day INTEGER NOT NULL DEFAULT 1,
  every_months INTEGER NOT NULL DEFAULT 1,
  next_period TEXT NOT NULL,
  split_mode TEXT NOT NULL DEFAULT 'percent',
  visibility TEXT NOT NULL DEFAULT 'all',
  paid_by TEXT,
  splits TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- Migraciones de datos que solo deben ejecutarse una vez.
CREATE TABLE IF NOT EXISTS migrations (
  name TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

-- Tiendas guardadas del hogar (no desaparecen al vaciar la lista).
CREATE TABLE IF NOT EXISTS stores (
  household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  PRIMARY KEY (household_id, name)
);

CREATE INDEX IF NOT EXISTS idx_tasks_household ON tasks(household_id);
CREATE INDEX IF NOT EXISTS idx_activity_household ON activity(household_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_shopping_household ON shopping_items(household_id);
CREATE INDEX IF NOT EXISTS idx_completions_task ON completions(task_id, completed_at DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_household ON expenses(household_id);
CREATE INDEX IF NOT EXISTS idx_expense_splits_expense ON expense_splits(expense_id);
`)

// Migraciones: añaden columnas nuevas a bases de datos existentes.
try {
  // Turnos de una tarea: lista ordenada de personas (JSON).
  db.exec("ALTER TABLE tasks ADD COLUMN rotation TEXT NOT NULL DEFAULT '[]'")
} catch {
  /* la columna ya existe */
}
try {
  // A quién le tocaba antes de completarla (para poder deshacer el turno).
  db.exec('ALTER TABLE completions ADD COLUMN assigned_before TEXT')
} catch {
  /* la columna ya existe */
}
try {
  // Quién adelantó el dinero de un gasto (NULL en los gastos antiguos).
  db.exec('ALTER TABLE expenses ADD COLUMN paid_by TEXT')
} catch {
  /* la columna ya existe */
}
for (const sql of [
  // Mes al que cuenta el gasto (AAAA-MM), de qué gasto fijo viene y foto del ticket.
  'ALTER TABLE expenses ADD COLUMN period TEXT',
  'ALTER TABLE expenses ADD COLUMN fixed_id TEXT',
  'ALTER TABLE expenses ADD COLUMN receipt TEXT',
  // Presupuesto mensual del hogar (0 = sin presupuesto).
  'ALTER TABLE households ADD COLUMN budget REAL NOT NULL DEFAULT 0',
]) {
  try {
    db.exec(sql)
  } catch {
    /* la columna ya existe */
  }
}
db.exec('UPDATE expenses SET period = substr(created_at, 1, 7) WHERE period IS NULL')
try {
  // Recordatorios: hora de la mañana ('' = desactivado) y aviso de la tarde.
  db.exec("ALTER TABLE members ADD COLUMN reminder_morning TEXT NOT NULL DEFAULT '08:30'")
} catch {
  /* la columna ya existe */
}
try {
  db.exec('ALTER TABLE members ADD COLUMN reminder_evening INTEGER NOT NULL DEFAULT 1')
} catch {
  /* la columna ya existe */
}
try {
  db.exec('ALTER TABLE members ADD COLUMN last_morning_sent TEXT')
} catch {
  /* la columna ya existe */
}
try {
  db.exec('ALTER TABLE members ADD COLUMN last_evening_sent TEXT')
} catch {
  /* la columna ya existe */
}
try {
  // Cantidad de la compra como número + unidad (antes solo texto libre).
  db.exec('ALTER TABLE shopping_items ADD COLUMN qty REAL NOT NULL DEFAULT 1')
} catch {
  /* la columna ya existe */
}
try {
  db.exec("ALTER TABLE shopping_items ADD COLUMN unit TEXT NOT NULL DEFAULT 'ud'")
} catch {
  /* la columna ya existe */
}
try {
  db.exec("ALTER TABLE categories ADD COLUMN emoji TEXT NOT NULL DEFAULT ''")
} catch {
  /* la columna ya existe */
}
try {
  // 1 = la persona entra con un PIN inicial dado por un admin y debe crear el suyo.
  db.exec('ALTER TABLE members ADD COLUMN must_change_pin INTEGER NOT NULL DEFAULT 0')
} catch {
  /* la columna ya existe */
}
try {
  db.exec("ALTER TABLE members ADD COLUMN avatar TEXT NOT NULL DEFAULT ''")
} catch {
  /* la columna ya existe */
}
try {
  db.exec('ALTER TABLE tasks ADD COLUMN weekday INTEGER NOT NULL DEFAULT -1')
} catch {
  /* la columna ya existe */
}
try {
  db.exec('ALTER TABLE tasks ADD COLUMN allow_notes INTEGER NOT NULL DEFAULT 0')
} catch {
  /* la columna ya existe */
}
try {
  db.exec('ALTER TABLE tasks ADD COLUMN multi_per_day INTEGER NOT NULL DEFAULT 0')
} catch {
  /* la columna ya existe */
}
try {
  db.exec("ALTER TABLE completions ADD COLUMN note TEXT NOT NULL DEFAULT ''")
} catch {
  /* la columna ya existe */
}
try {
  db.exec("ALTER TABLE shopping_items ADD COLUMN store TEXT NOT NULL DEFAULT ''")
} catch {
  /* la columna ya existe */
}
try {
  db.exec("ALTER TABLE shopping_items ADD COLUMN stores TEXT NOT NULL DEFAULT '[]'")
} catch {
  /* la columna ya existe */
}
try {
  db.exec("ALTER TABLE tasks ADD COLUMN note_options TEXT NOT NULL DEFAULT '[]'")
} catch {
  /* la columna ya existe */
}
// Recordatorio con hora de cada tarea («HH:MM» o vacío) y el día en que se
// envió por última vez, para no mandarlo dos veces el mismo día.
try {
  db.exec("ALTER TABLE tasks ADD COLUMN remind_at TEXT NOT NULL DEFAULT ''")
} catch {
  /* la columna ya existe */
}
try {
  db.exec('ALTER TABLE tasks ADD COLUMN remind_sent TEXT')
} catch {
  /* la columna ya existe */
}

// Migra la tienda única existente a la lista de tiendas (un producto puede
// comprarse en varias tiendas). Se conserva `store` como tienda principal.
try {
  const rows = db.prepare("SELECT id, store FROM shopping_items WHERE store <> '' AND stores = '[]'").all()
  const upd = db.prepare('UPDATE shopping_items SET stores = ? WHERE id = ?')
  for (const row of rows) {
    upd.run(JSON.stringify([row.store]), row.id)
  }
} catch {
  /* sin productos todavía */
}

// La tarea de ejemplo del bebé queda como registro repetible con anotaciones.
try {
  db.prepare("UPDATE tasks SET multi_per_day = 1, allow_notes = 1 WHERE id = 't_bebe'").run()
  db.prepare("UPDATE tasks SET note_options = ? WHERE id = 't_bebe' AND note_options = '[]'").run(
    JSON.stringify(['Mojado', 'Sucio', 'Ambos']),
  )
} catch {
  /* base de datos sin tareas todavía */
}

// Los productos de demostración creados antes de existir la columna `store`
// reciben su tienda para que el filtro por tienda tenga contenido.
const demoStores = {
  s_leche: 'Mercadona',
  s_pan: 'Mercadona',
  s_panales: 'Día',
  s_platanos: 'Aldi',
  s_detergente: 'Día',
  s_yogur: 'Mercadona',
  s_tomates: 'Mercadona',
}
for (const [itemId, store] of Object.entries(demoStores)) {
  try {
    db.prepare("UPDATE shopping_items SET store = ? WHERE id = ? AND store = ''").run(store, itemId)
  } catch {
    /* base de datos sin lista de compras todavía */
  }
}

// Avatares por defecto para los perfiles de demostración creados antes de
// que existiera la columna `avatar`.
const demoAvatars = { m_papa: '👨🏻', m_mama: '👩🏻', m_abuela: '👵🏻', m_tio: '🧔🏻', m_sofia: '👧🏻' }
for (const [id, emoji] of Object.entries(demoAvatars)) {
  try {
    db.prepare("UPDATE members SET avatar = ? WHERE id = ? AND avatar = ''").run(emoji, id)
  } catch {
    /* base de datos sin tabla de miembros todavía */
  }
}

export const uid = () => crypto.randomUUID()
export const nowIso = () => new Date().toISOString()

export function hashPin(pin, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(pin), salt, 32).toString('hex')
  return { hash, salt }
}

export function verifyPin(pin, salt, hash) {
  const candidate = crypto.scryptSync(String(pin), salt, 32).toString('hex')
  const a = Buffer.from(candidate, 'hex')
  const b = Buffer.from(hash, 'hex')
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

/* ---------- fechas (hora local del servidor) ---------- */

export function dateKey(date = new Date()) {
  const d = typeof date === 'string' ? parseLocalDate(date) : date
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parseLocalDate(value) {
  if (value instanceof Date) return value
  const [y, m, d] = String(value).slice(0, 10).split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0)
}

export function addDays(value, days) {
  const d = typeof value === 'string' ? parseLocalDate(value) : new Date(value)
  d.setDate(d.getDate() + days)
  return dateKey(d)
}

// Devuelve la próxima fecha (hoy o después) que cae en el día de la semana indicado.
export function upcomingWeekday(weekday, from = dateKey()) {
  const wd = Number(weekday)
  if (!Number.isInteger(wd) || wd < 0 || wd > 6) return from
  const diff = (wd - parseLocalDate(from).getDay() + 7) % 7
  return addDays(from, diff)
}

export function nextDue(value, recurrence, intervalDays = 1, weekday = -1) {
  const base = typeof value === 'string' ? value : dateKey(value)
  switch (recurrence) {
    case 'daily':
      return addDays(base, 1)
    case 'weekdays': {
      let next = addDays(base, 1)
      while ([0, 6].includes(parseLocalDate(next).getDay())) next = addDays(next, 1)
      return next
    }
    case 'weekly': {
      const wd = Number(weekday)
      if (Number.isInteger(wd) && wd >= 0 && wd <= 6) {
        let next = addDays(base, 1)
        while (parseLocalDate(next).getDay() !== wd) next = addDays(next, 1)
        return next
      }
      return addDays(base, 7)
    }
    case 'monthly': {
      const d = parseLocalDate(base)
      const targetDay = d.getDate()
      d.setMonth(d.getMonth() + 1)
      if (d.getDate() < targetDay) d.setDate(0)
      return dateKey(d)
    }
    case 'custom':
      return addDays(base, Math.max(1, Number(intervalDays) || 1))
    default:
      return null
  }
}

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function generateHouseholdCode() {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = ''
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]
    }
    const exists = db.prepare('SELECT 1 FROM households WHERE code = ?').get(code)
    if (!exists) return code
  }
  return `CASA${Date.now().toString(36).toUpperCase().slice(-4)}`
}

export function logActivity({ householdId, memberId, type, entityId = null, title, detail = '', createdAt = nowIso() }) {
  db.prepare(
    `INSERT INTO activity (id, household_id, member_id, type, entity_id, title, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(uid(), householdId, memberId, type, entityId, title, detail, createdAt)
}

export function addMemberRow({ householdId, name, role = 'member', pin, color = '#2563EB', avatar = '', pushEnabled = 1, mustChangePin = false }) {
  const { hash, salt } = hashPin(pin)
  const id = uid()
  db.prepare(
    `INSERT INTO members (id, household_id, name, role, pin_hash, pin_salt, color, avatar, push_enabled, must_change_pin, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, householdId, name, role, hash, salt, color, avatar, pushEnabled ? 1 : 0, mustChangePin ? 1 : 0, nowIso())
  return id
}

// PIN inicial aleatorio de 4 dígitos (evita los más obvios).
export function randomPin() {
  const weak = new Set(['0000', '1111', '1234', '4321', '2222', '9999'])
  let pin
  do pin = String(crypto.randomInt(10000)).padStart(4, '0')
  while (weak.has(pin))
  return pin
}

export function addStarterContent(householdId, adminId) {
  const today = dateKey()
  const starter = [
    {
      title: 'Lavar los platos',
      notes: 'Dejar la cocina recogida antes de dormir.',
      category: 'cocina',
      recurrence: 'daily',
      due: today,
    },
    {
      title: 'Sacar la basura',
      notes: 'Orgánico e inorgánico.',
      category: 'casa',
      recurrence: 'weekly',
      due: today,
    },
    {
      title: 'Hacer la compra de la semana',
      notes: '',
      category: 'compras',
      recurrence: 'weekly',
      due: addDays(today, 2),
    },
  ]
  for (const item of starter) {
    db.prepare(
      `INSERT INTO tasks (id, household_id, title, notes, category, visibility, recurrence, interval_days, due_date, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, 'all', ?, 1, ?, ?, ?)`,
    ).run(uid(), householdId, item.title, item.notes, item.category, item.recurrence, item.due, adminId, nowIso())
  }
  db.prepare(
    `INSERT INTO shopping_items (id, household_id, name, quantity, category, store, stores, added_by, created_at)
     VALUES (?, ?, 'Leche', '1 L', 'lacteos', 'Mercadona', '["Mercadona"]', ?, ?)`,
  ).run(uid(), householdId, adminId, nowIso())
}

/* ---------- demo ---------- */

export const DEMO_HOUSEHOLD_ID = 'hh_demo_casa'

export function ensureDemo() {
  const existing = db.prepare('SELECT id FROM households LIMIT 1').get()
  if (existing) return

  const householdId = DEMO_HOUSEHOLD_ID
  db.prepare('INSERT INTO households (id, name, code, created_at) VALUES (?, ?, ?, ?)').run(
    householdId,
    'Casa García',
    'CASA-DEMO',
    nowIso(),
  )

  const members = [
    { id: 'm_papa', name: 'Andrés', role: 'admin', color: '#2563EB', avatar: '👨🏻' },
    { id: 'm_mama', name: 'Lucía', role: 'admin', color: '#E11D48', avatar: '👩🏻' },
    { id: 'm_abuela', name: 'Elena', role: 'member', color: '#059669', avatar: '👵🏻' },
    { id: 'm_tio', name: 'Marco', role: 'member', color: '#D97706', avatar: '🧔🏻' },
    { id: 'm_sofia', name: 'Sofía', role: 'member', color: '#7C3AED', avatar: '👧🏻' },
  ]
  for (const m of members) {
    const { hash, salt } = hashPin('1234')
    db.prepare(
      `INSERT INTO members (id, household_id, name, role, pin_hash, pin_salt, color, avatar, push_enabled, last_seen_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    ).run(m.id, householdId, m.name, m.role, hash, salt, m.color, m.avatar, nowIso(), nowIso())
  }

  const today = dateKey()
  const tasks = [
    {
      id: 't_bebe',
      title: 'Cambiar al bebé',
      notes: 'Pañal limpio, crema y ropa cómoda.',
      category: 'bebe',
      visibility: 'selected',
      members: ['m_papa', 'm_mama'],
      recurrence: 'none',
      multiPerDay: 1,
      allowNotes: 1,
      noteOptions: ['Mojado', 'Sucio', 'Ambos'],
      due: today,
      assigned: 'm_papa',
    },
    {
      id: 't_platos',
      title: 'Lavar los platos',
      notes: 'Dejar la cocina recogida.',
      category: 'cocina',
      visibility: 'all',
      recurrence: 'daily',
      due: today,
    },
    {
      id: 't_basura',
      title: 'Sacar la basura',
      notes: 'Orgánico antes de las 21:00.',
      category: 'casa',
      visibility: 'all',
      recurrence: 'weekly',
      due: today,
    },
    {
      id: 't_medicina',
      title: 'Dar la medicina al bebé',
      notes: '5 ml después del desayuno.',
      category: 'salud',
      visibility: 'selected',
      members: ['m_papa', 'm_mama'],
      recurrence: 'daily',
      due: today,
      assigned: 'm_mama',
    },
    {
      id: 't_mochila',
      title: 'Preparar la mochila de Sofía',
      notes: 'Agenda, estuche y botella de agua.',
      category: 'escuela',
      visibility: 'selected',
      members: ['m_mama', 'm_abuela'],
      recurrence: 'weekdays',
      due: today,
    },
    {
      id: 't_plantas',
      title: 'Regar las plantas',
      notes: 'Las del balcón y el ficus del salón.',
      category: 'casa',
      visibility: 'all',
      recurrence: 'weekly',
      due: addDays(today, 2),
    },
    {
      id: 't_bano',
      title: 'Limpiar el baño',
      notes: 'Baño pequeño y baño principal.',
      category: 'casa',
      visibility: 'all',
      recurrence: 'weekly',
      due: addDays(today, 4),
    },
    {
      id: 't_ropa',
      title: 'Poner una lavadora',
      notes: 'Ropa clara a 30°.',
      category: 'casa',
      visibility: 'all',
      recurrence: 'weekly',
      due: addDays(today, -1),
    },
    {
      id: 't_aspirar',
      title: 'Pasar la aspiradora',
      notes: 'Salón y pasillo.',
      category: 'casa',
      visibility: 'all',
      recurrence: 'custom',
      intervalDays: 10,
      due: today,
      completedBy: 'm_abuela',
      completedHoursAgo: 3,
    },
    {
      id: 't_compra',
      title: 'Ir al supermercado',
      notes: 'Revisar la lista de compras antes de salir.',
      category: 'compras',
      visibility: 'all',
      recurrence: 'weekly',
      due: addDays(today, 1),
    },
  ]

  for (const t of tasks) {
    const completedAt = t.completedBy
      ? new Date(Date.now() - (t.completedHoursAgo || 1) * 3600_000).toISOString()
      : null
    const due = completedAt && t.completedBy ? nextDue(t.due, t.recurrence, t.intervalDays) : t.due
    db.prepare(
      `INSERT INTO tasks (id, household_id, title, notes, category, visibility, recurrence, interval_days, allow_notes,
        multi_per_day, note_options, due_date, assigned_to, created_by, completed_by, completed_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'm_mama', ?, ?, ?)`,
    ).run(
      t.id,
      householdId,
      t.title,
      t.notes || '',
      t.category,
      t.visibility,
      t.recurrence,
      t.intervalDays || 1,
      t.allowNotes ? 1 : 0,
      t.multiPerDay ? 1 : 0,
      JSON.stringify(t.noteOptions || []),
      due,
      t.assigned || null,
      completedAt ? t.completedBy : null,
      completedAt,
      new Date(Date.now() - 14 * 24 * 3600_000).toISOString(),
    )

    if (t.members) {
      const insert = db.prepare('INSERT INTO task_members (task_id, member_id) VALUES (?, ?)')
      for (const memberId of t.members) insert.run(t.id, memberId)
    }
    if (completedAt) {
      db.prepare(
        `INSERT INTO completions (id, task_id, member_id, completed_at, due_before) VALUES (?, ?, ?, ?, ?)`,
      ).run(uid(), t.id, t.completedBy, completedAt, t.due)
      logActivity({
        householdId,
        memberId: t.completedBy,
        type: 'task_completed',
        entityId: t.id,
        title: `completó «${t.title}»`,
        createdAt: completedAt,
      })
    }
  }

  const items = [
    { id: 's_leche', name: 'Leche entera', quantity: '2 L', category: 'lacteos', store: 'Mercadona', added: 'm_mama', priority: 1 },
    { id: 's_pan', name: 'Pan integral', quantity: '1 barra', category: 'panaderia', store: 'Mercadona', added: 'm_abuela' },
    { id: 's_panales', name: 'Pañales talla M', quantity: '1 paquete', category: 'bebe', store: 'Día', added: 'm_papa', priority: 1 },
    { id: 's_platanos', name: 'Plátanos', quantity: '6', category: 'frutas', store: 'Aldi', added: 'm_sofia' },
    { id: 's_detergente', name: 'Detergente', quantity: '1', category: 'limpieza', store: 'Día', added: 'm_tio' },
    { id: 's_yogur', name: 'Yogures naturales', quantity: '4', category: 'lacteos', store: 'Mercadona', added: 'm_mama' },
    { id: 's_tomates', name: 'Tomates', quantity: '1 kg', category: 'verduras', store: 'Mercadona', added: 'm_abuela', priority: 1 },
  ]

  for (const item of items) {
    const created = new Date(Date.now() - 26 * 3600_000).toISOString()
    db.prepare(
      `INSERT INTO shopping_items (id, household_id, name, quantity, category, store, stores, priority, added_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(item.id, householdId, item.name, item.quantity, item.category, item.store || '', JSON.stringify(item.store ? [item.store] : []), item.priority || 0, item.added, created)
  }

  const boughtAt = new Date(Date.now() - 5 * 3600_000).toISOString()
  db.prepare(
    `UPDATE shopping_items SET status='bought', bought_by='m_papa', bought_at=? WHERE id='s_yogur'`,
  ).run(boughtAt)
  logActivity({
    householdId,
    memberId: 'm_papa',
    type: 'item_bought',
    entityId: 's_yogur',
    title: 'compró «Yogures naturales»',
    createdAt: boughtAt,
  })

  const expenses = [
    {
      id: 'e_alquiler',
      paidBy: 'm_papa',
      title: 'Alquiler / Renta del piso',
      total: 1100,
      recurring: 1,
      cycleLabel: 'Mes actual',
      splitMode: 'percent',
      visibility: 'all',
      members: ['m_papa', 'm_mama', 'm_tio'],
      splits: [
        { memberId: 'm_papa', value: 45, paid: 1, hoursAgo: 26 },
        { memberId: 'm_mama', value: 35, paid: 1, hoursAgo: 24 },
        { memberId: 'm_tio', value: 20, paid: 0 },
      ],
    },
    {
      id: 'e_luz',
      paidBy: 'm_mama',
      title: 'Factura luz y energía',
      total: 120,
      recurring: 1,
      cycleLabel: 'Bimestre actual',
      splitMode: 'percent',
      visibility: 'all',
      members: ['m_papa', 'm_mama', 'm_tio'],
      splits: [
        { memberId: 'm_papa', value: 34, paid: 1, hoursAgo: 20 },
        { memberId: 'm_mama', value: 33, paid: 0 },
        { memberId: 'm_tio', value: 33, paid: 0 },
      ],
    },
    {
      id: 'e_farmacia',
      title: 'Farmacia del bebé',
      total: 48,
      recurring: 0,
      cycleLabel: 'Eventual',
      splitMode: 'amount',
      visibility: 'selected',
      members: ['m_papa', 'm_mama'],
      splits: [
        { memberId: 'm_papa', value: 24, paid: 1, hoursAgo: 6 },
        { memberId: 'm_mama', value: 24, paid: 0 },
      ],
    },
  ]

  const insertExpense = db.prepare(
    `INSERT INTO expenses (id, household_id, title, total, recurring, cycle_label, split_mode, visibility, paid_by, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const insertSplit = db.prepare(
    `INSERT INTO expense_splits (expense_id, member_id, value, paid, paid_at) VALUES (?, ?, ?, ?, ?)`,
  )

  for (const exp of expenses) {
    insertExpense.run(
      exp.id,
      householdId,
      exp.title,
      exp.total,
      exp.recurring,
      exp.cycleLabel,
      exp.splitMode,
      exp.visibility,
      exp.paidBy || null,
      'm_papa',
      new Date(Date.now() - 30 * 24 * 3600_000).toISOString(),
    )
    for (const sp of exp.splits) {
      const paid = sp.paid || sp.memberId === exp.paidBy
      insertSplit.run(
        exp.id,
        sp.memberId,
        sp.value,
        paid ? 1 : 0,
        paid ? new Date(Date.now() - (sp.hoursAgo || 1) * 3600_000).toISOString() : null,
      )
    }
  }

  logActivity({
    householdId,
    memberId: 'm_papa',
    type: 'expense_created',
    entityId: 'e_alquiler',
    title: 'añadió el gasto «Alquiler / Renta del piso»',
    detail: '1.100,00 €',
    createdAt: new Date(Date.now() - 30 * 24 * 3600_000).toISOString(),
  })

  logActivity({
    householdId,
    memberId: 'm_mama',
    type: 'task_created',
    entityId: 't_bebe',
    title: 'añadió «Cambiar al bebé»',
    detail: 'Solo Andrés y Lucía',
    createdAt: new Date(Date.now() - 7 * 3600_000).toISOString(),
  })
  logActivity({
    householdId,
    memberId: 'm_sofia',
    type: 'item_added',
    entityId: 's_platanos',
    title: 'añadió «Plátanos» a la compra',
    createdAt: new Date(Date.now() - 9 * 3600_000).toISOString(),
  })
  logActivity({
    householdId,
    memberId: 'm_tio',
    type: 'item_added',
    entityId: 's_detergente',
    title: 'añadió «Detergente» a la compra',
    createdAt: new Date(Date.now() - 28 * 3600_000).toISOString(),
  })
}

ensureDemo()
