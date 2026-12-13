import express from 'express'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  db,
  uid,
  nowIso,
  dateKey,
  addDays,
  nextDue,
  upcomingWeekday,
  parseLocalDate,
  hashPin,
  verifyPin,
  generateHouseholdCode,
  logActivity,
  addMemberRow,
  addStarterContent,
  randomPin,
  DATA_DIR,
} from './db.js'
import { vapidPublicKey, notifyHouseholdMembers } from './push.js'
import { adminAuth, registerAdminRoutes, superAdminCredentials } from './admin.js'
import { createBackup, scheduleDailyBackups } from './backup.js'
import { sendOffsite } from './offsite.js'
import { limitStore } from './limits.js'
import { getSetting } from './settings.js'
import { registerSiteRoutes, runSiteMigrations } from './site.js'
import { recordObservedPrice, registerPriceRoutes, schedulePriceImports } from './prices.js'
import { householdPlan, isFull, planSettings, publicPlans, registerPlanRoutes, requireFull, runPlanMigrations, upgradeError } from './plans.js'
import { TIME_RE, buildReminder, startReminders } from './reminders.js'
import { REPEATS, occursOn } from './calendar.js'
import {
  UNITS,
  cleanQty,
  formatQuantity,
  parseItemText,
  guessCategory,
  householdMemory,
  normUnit,
  parseQuantityText,
  productMemory,
  rememberProduct,
  runShoppingMigrations,
  runOnce,
} from './shopping.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = Number(process.env.PORT || 3001)
const HOST = process.env.HOST || '0.0.0.0'

app.disable('x-powered-by')
app.set('trust proxy', 1)
// El aviso de pago de Stripe necesita el cuerpo sin procesar para comprobar la firma.
const jsonBody = express.json({ limit: '256kb' })
app.use((req, res, next) => (req.path === '/api/billing/webhook' ? next() : jsonBody(req, res, next)))
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'same-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  next()
})

/* ---------------- utilidades ---------------- */

// Categorías iniciales de cada hogar. «otros» siempre existe: es donde van
// las tareas y productos cuando se borra su categoría.
const DEFAULT_CATEGORIES = {
  task: [
    ['casa', 'Casa', '🏠'], ['cocina', 'Cocina', '🍳'], ['bebe', 'Bebé', '👶'], ['escuela', 'Escuela', '🎒'],
    ['salud', 'Salud', '💊'], ['mascotas', 'Mascotas', '🐾'], ['compras', 'Compras', '🛒'], ['otros', 'Otros', '📦'],
  ],
  // En el orden en que se suele recorrer el súper (así se ordena la lista).
  shop: [
    ['frutas', 'Frutas', '🍎'], ['verduras', 'Verduras', '🥦'], ['lacteos', 'Lácteos y huevos', '🥛'],
    ['panaderia', 'Panadería', '🥖'], ['carnes', 'Carne y pescado', '🥩'], ['despensa', 'Despensa', '🫙'],
    ['congelados', 'Congelados', '🧊'], ['bebidas', 'Bebidas', '🥤'], ['higiene', 'Higiene', '🧴'],
    ['limpieza', 'Limpieza', '🧽'], ['bebe', 'Bebé', '👶'], ['mascotas', 'Mascotas', '🐾'], ['otros', 'Otros', '📦'],
  ],
}
const CATEGORY_KINDS = new Set(['task', 'shop'])

function ensureCategories(householdId) {
  const has = db.prepare('SELECT 1 FROM categories WHERE household_id = ? LIMIT 1').get(householdId)
  if (has) return
  const insert = db.prepare('INSERT OR IGNORE INTO categories (id, household_id, kind, slug, label, emoji, position) VALUES (?, ?, ?, ?, ?, ?, ?)')
  for (const kind of CATEGORY_KINDS) {
    DEFAULT_CATEGORIES[kind].forEach(([slug, label, emoji], i) => insert.run(uid(), householdId, kind, slug, label, emoji, i))
  }
}

function householdCategories(householdId, kind) {
  ensureCategories(householdId)
  return db
    .prepare("SELECT id, slug, label, emoji FROM categories WHERE household_id = ? AND kind = ? ORDER BY slug = 'otros', position ASC, label ASC")
    .all(householdId, kind)
}

function categorySlugs(householdId, kind) {
  return new Set(householdCategories(householdId, kind).map((c) => c.slug))
}

// Guarda en el hogar las tiendas que se usan en los productos.
function rememberStores(householdId, names) {
  const insert = db.prepare('INSERT OR IGNORE INTO stores (household_id, name) VALUES (?, ?)')
  for (const name of names) if (name) insert.run(householdId, name)
}
const RECURRENCES = new Set(['none', 'daily', 'weekdays', 'weekly', 'monthly', 'custom'])
const COLOR_RE = /^#[0-9a-fA-F]{6}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

// Identificador creado en el móvil para lo que se hace sin conexión: así las
// acciones siguientes pueden referirse a ello y un reintento no lo duplica.
const CLIENT_ID_RE = /^c-[a-z0-9]{10,40}$/
const clientId = (value) => (typeof value === 'string' && CLIENT_ID_RE.test(value) ? value : null)

// Dirección pública de la web (para enlaces de pago, sitemap…): la del
// superadmin si está puesta; si no, la de la petición.
function baseUrl(req) {
  const configured = String(getSetting('site').siteUrl || '').replace(/\/+$/, '')
  return configured || `${req.protocol}://${req.get('host')}`
}

const clean = (value, max = 200) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : ''
const cleanMultiline = (value, max = 800) =>
  typeof value === 'string' ? value.trim().slice(0, max) : ''
// Todos los PIN son de 4 dígitos.
const validPin = (pin) => typeof pin === 'string' && /^\d{4}$/.test(pin)
const PIN_ERROR = 'El PIN debe tener 4 dígitos.'
const validDate = (value) => typeof value === 'string' && DATE_RE.test(value)

function publicMember(row) {
  return {
    id: row.id,
    householdId: row.household_id,
    name: row.name,
    role: row.role,
    color: row.color,
    avatar: row.avatar || '',
    pushEnabled: Boolean(row.push_enabled),
    active: Boolean(row.active),
    lastSeenAt: row.last_seen_at,
    hasPush: Boolean(row.has_push),
    mustChangePin: Boolean(row.must_change_pin),
    reminderMorning: row.reminder_morning ?? '08:30',
    reminderEvening: row.reminder_evening === undefined ? true : Boolean(row.reminder_evening),
  }
}

// Las sesiones caducan a los 180 días: en el panel de casa se entra pocas
// veces, pero un móvil perdido no debe quedar con acceso para siempre.
const SESSION_TTL_MS = 180 * 24 * 3600_000
const sessionCutoff = () => new Date(Date.now() - SESSION_TTL_MS).toISOString()

// Limpieza diaria: sesiones caducadas y actividad de hace más de un año
// (el historial crece sin parar y cada carga lo recorre).
function purgeExpiredSessions() {
  db.prepare('DELETE FROM sessions WHERE created_at < ?').run(sessionCutoff())
  db.prepare('DELETE FROM activity WHERE created_at < ?').run(new Date(Date.now() - 365 * 24 * 3600_000).toISOString())
}
purgeExpiredSessions()
setInterval(purgeExpiredSessions, 24 * 3600_000).unref()

function getSession(token) {
  if (!token || typeof token !== 'string') return null
  const row = db
    .prepare(
      `SELECT s.token, m.*, h.name AS household_name, h.code AS household_code,
              (SELECT COUNT(*) FROM push_subscriptions ps WHERE ps.member_id = m.id) AS has_push
       FROM sessions s
       JOIN members m ON m.id = s.member_id
       JOIN households h ON h.id = m.household_id
       WHERE s.token = ? AND m.active = 1 AND s.created_at >= ?`,
    )
    .get(token, sessionCutoff())
  return row || null
}

function auth(req, res, next) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : String(req.query.token || '')
  const session = getSession(token)
  if (!session) return res.status(401).json({ error: 'Sesión no válida. Vuelve a entrar.' })
  req.session = session
  req.me = publicMember(session)
  req.household = {
    id: session.household_id,
    name: session.household_name,
    code: session.household_code,
  }
  req.token = token
  // Con el PIN inicial solo se puede crear el PIN propio (o salir).
  if (session.must_change_pin) {
    const allowed =
      (req.method === 'PATCH' && req.path === '/api/me') ||
      (req.method === 'POST' && req.path === '/api/auth/logout') ||
      (req.method === 'GET' && (req.path === '/api/bootstrap' || req.path === '/api/events'))
    if (!allowed) return res.status(403).json({ error: 'Antes de seguir, crea tu propio PIN.', mustChangePin: true })
  }
  next()
}

function adminOnly(req, res, next) {
  if (req.session.role !== 'admin') {
    return res.status(403).json({ error: 'Solo los administradores pueden hacer esto.' })
  }
  next()
}

function householdMembers(householdId, { activeOnly = true } = {}) {
  const rows = db
    .prepare(
      `SELECT m.*, (SELECT COUNT(*) FROM push_subscriptions ps WHERE ps.member_id = m.id) AS has_push
       FROM members m WHERE m.household_id = ? ${activeOnly ? 'AND m.active = 1' : ''}
       ORDER BY m.created_at ASC`,
    )
    .all(householdId)
  return rows.map(publicMember)
}

function taskAllowedMembers(taskId) {
  return db.prepare('SELECT member_id FROM task_members WHERE task_id = ?').all(taskId).map((r) => r.member_id)
}

function canSeeTask(session, task) {
  if (session.role === 'admin') return true
  if (task.visibility === 'all') return true
  return taskAllowedMembers(task.id).includes(session.id)
}

function taskRecipients(task, session, { excludeSelf = true } = {}) {
  // Si la tarea está asignada a una persona concreta, solo se le avisa a ella.
  if (task.assigned_to) {
    const ids = [task.assigned_to]
    return excludeSelf ? ids.filter((id) => id !== session.id) : ids
  }
  const active = householdMembers(session.household_id).map((m) => m.id)
  let ids
  if (task.visibility === 'all') ids = active
  else {
    const allowed = new Set(taskAllowedMembers(task.id))
    ids = active.filter((id) => allowed.has(id))
  }
  return excludeSelf ? ids.filter((id) => id !== session.id) : ids
}

function serializeTask(task, session) {
  const allowed = task.visibility === 'all' ? [] : taskAllowedMembers(task.id)
  const today = dateKey()
  const multiPerDay = Boolean(task.multi_per_day)
  const completedDay = task.completed_at ? dateKey(new Date(task.completed_at)) : null
  const isDone = multiPerDay ? false : task.recurrence === 'none' ? Boolean(task.completed_at) : completedDay === today
  let state = 'today'
  if (isDone) state = 'done'
  else if (!multiPerDay && task.due_date && task.due_date > today) state = 'upcoming'
  else if (!multiPerDay && task.due_date && task.due_date < today) state = 'overdue'

  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)
  const completionsToday = db
    .prepare('SELECT COUNT(*) AS n FROM completions WHERE task_id = ? AND completed_at >= ?')
    .get(task.id, startOfToday.toISOString()).n
  const lastCompletion = db
    .prepare('SELECT note FROM completions WHERE task_id = ? ORDER BY completed_at DESC LIMIT 1')
    .get(task.id)

  let noteOptions = []
  try {
    noteOptions = JSON.parse(task.note_options || '[]')
  } catch {
    noteOptions = []
  }
  if (!Array.isArray(noteOptions)) noteOptions = []
  let rotation = []
  try {
    rotation = JSON.parse(task.rotation || '[]')
  } catch {
    rotation = []
  }
  if (!Array.isArray(rotation)) rotation = []

  return {
    id: task.id,
    title: task.title,
    notes: task.notes,
    category: task.category,
    visibility: task.visibility,
    recurrence: task.recurrence,
    intervalDays: task.interval_days,
    weekday: task.weekday,
    allowNotes: Boolean(task.allow_notes),
    noteOptions,
    rotation,
    remindAt: task.remind_at || '',
    multiPerDay,
    completionsToday,
    lastNote: lastCompletion?.note || '',
    dueDate: task.due_date,
    assignedTo: task.assigned_to,
    createdBy: task.created_by,
    completedBy: task.completed_by,
    completedAt: task.completed_at,
    createdAt: task.created_at,
    isDone,
    state,
    allowedMemberIds: allowed,
    canComplete: canSeeTask(session, task),
    canManage: session.role === 'admin' || task.created_by === session.id,
    isMine: task.assigned_to === session.id,
  }
}

function serializeItem(item) {
  let stores = []
  try {
    stores = JSON.parse(item.stores || '[]')
  } catch {
    stores = []
  }
  if (!Array.isArray(stores)) stores = []
  stores = stores.filter((s) => typeof s === 'string' && s).slice(0, 12)
  return {
    id: item.id,
    name: item.name,
    quantity: item.quantity,
    category: item.category,
    store: stores[0] || item.store || '',
    stores,
    qty: item.qty || 1,
    unit: item.unit || 'ud',
    note: item.note,
    priority: Boolean(item.priority),
    status: item.status,
    addedBy: item.added_by,
    boughtBy: item.bought_by,
    boughtAt: item.bought_at,
    createdAt: item.created_at,
  }
}

function expenseSplitRows(expenseId) {
  return db.prepare('SELECT * FROM expense_splits WHERE expense_id = ? ORDER BY member_id ASC').all(expenseId)
}

function expenseParticipantIds(expenseId) {
  return expenseSplitRows(expenseId).map((row) => row.member_id)
}

function canSeeExpense(session, expense) {
  if (session.role === 'admin') return true
  if (expense.visibility === 'all') return true
  return expenseParticipantIds(expense.id).includes(session.id)
}

function activityIsVisible(session, entry) {
  if (typeof entry.type !== 'string' || !entry.entity_id) return true
  if (entry.type.startsWith('task_')) {
    const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(entry.entity_id)
    if (!task) return true
    return canSeeTask(session, task)
  }
  if (entry.type.startsWith('expense_')) {
    const expense = db.prepare('SELECT * FROM expenses WHERE id = ?').get(entry.entity_id)
    if (!expense) return true
    return canSeeExpense(session, expense)
  }
  return true
}

function expenseEuro(splitMode, total, value) {
  const v = Number(value) || 0
  return splitMode === 'percent' ? (Number(total) * v) / 100 : v
}

function serializeExpense(expense, session) {
  const splits = expenseSplitRows(expense.id).map((row) => ({
    memberId: row.member_id,
    value: row.value,
    paid: Boolean(row.paid),
    paidAt: row.paid_at,
  }))
  const mySplit = splits.find((split) => split.memberId === session.id)
  return {
    id: expense.id,
    title: expense.title,
    total: expense.total,
    recurring: Boolean(expense.recurring),
    cycleLabel: expense.cycle_label,
    splitMode: expense.split_mode,
    visibility: expense.visibility,
    createdBy: expense.created_by,
    createdAt: expense.created_at,
    paidBy: expense.paid_by || null,
    period: expense.period || String(expense.created_at).slice(0, 7),
    fixedId: expense.fixed_id || null,
    hasReceipt: Boolean(expense.receipt),
    splits,
    allPaid: splits.length > 0 && splits.every((split) => split.paid),
    paidCount: splits.filter((split) => split.paid).length,
    myPaid: Boolean(mySplit?.paid),
    myAmount: mySplit ? expenseEuro(expense.split_mode, expense.total, mySplit.value) : 0,
    canManage: session.role === 'admin' || expense.created_by === session.id,
  }
}

function expenseRecipients(expense, session, { excludeSelf = true } = {}) {
  const active = householdMembers(session.household_id).map((m) => m.id)
  let ids
  if (expense.visibility === 'all') ids = active
  else {
    const allowed = new Set(expenseParticipantIds(expense.id))
    ids = active.filter(
      (id) => allowed.has(id) || db.prepare('SELECT role FROM members WHERE id = ?').get(id)?.role === 'admin',
    )
  }
  return excludeSelf ? ids.filter((id) => id !== session.id) : ids
}

function bootstrap(req) {
  const session = req.session
  // Incluye a quien ya no está en casa: se separa más abajo en formerMembers.
  const members = householdMembers(session.household_id, { activeOnly: false })
  const memberById = new Map(members.map((m) => [m.id, m]))

  const taskRows = db
    .prepare(
      `SELECT t.* FROM tasks t
       WHERE t.household_id = ? AND t.archived = 0
       ORDER BY COALESCE(t.due_date, '9999-12-31') ASC, t.created_at ASC`,
    )
    .all(session.household_id)
    .filter((task) => canSeeTask(session, task))

  const oneDayAgo = new Date(Date.now() - 24 * 3600_000)
  const tasks = taskRows
    .map((task) => serializeTask(task, session))
    .filter(
      (task) => !(task.recurrence === 'none' && task.isDone && task.completedAt && new Date(task.completedAt) < oneDayAgo),
    )

  const items = db
    .prepare(
      `SELECT * FROM shopping_items WHERE household_id = ?
       ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END,
                priority DESC, created_at DESC`,
    )
    .all(session.household_id)
    .map(serializeItem)

  // Productos usados antes en esta casa: sirven de sugerencia para no repetir
  // nombres y para repetir la compra habitual con un toque.
  // «Lo de siempre»: los productos que más veces se han añadido en esta casa.
  const memory = householdMemory(session.household_id)
  const shopSuggestions = [...memory]
    .filter((m) => m.times > 0)
    .sort((a, b) => b.times - a.times)
    .slice(0, 40)
    .map((m) => ({ name: m.name, category: m.category, qty: m.qty, unit: m.unit, quantity: formatQuantity(m.qty, m.unit), store: m.store || '' }))

  const storeSet = new Set(
    db.prepare('SELECT name FROM stores WHERE household_id = ?').all(session.household_id).map((row) => row.name),
  )
  for (const item of items) {
    for (const s of item.stores) if (s) storeSet.add(s)
  }
  const stores = [...storeSet].sort((a, b) => a.localeCompare(b, 'es'))

  const expenseRows = db
    .prepare(
      `SELECT * FROM expenses WHERE household_id = ? AND archived = 0
       ORDER BY created_at DESC`,
    )
    .all(session.household_id)
    .filter((expense) => canSeeExpense(session, expense))
  const expenses = expenseRows.map((expense) => serializeExpense(expense, session))
  const myExpensesPending = expenses
    .filter((expense) => !expense.myPaid)
    .reduce((sum, expense) => sum + expense.myAmount, 0)

  const activityRows = db
    .prepare(
      `SELECT a.*, m.name AS member_name, m.color AS member_color, m.avatar AS member_avatar, m.active AS member_active
       FROM activity a LEFT JOIN members m ON m.id = a.member_id
       WHERE a.household_id = ? ORDER BY a.created_at DESC LIMIT 400`,
    )
    .all(session.household_id)
    .filter((entry) => activityIsVisible(session, entry))

  const activity = activityRows.slice(0, 80).map((a) => ({
    id: a.id,
    memberId: a.member_id,
    memberName: a.member_name || 'Alguien',
    memberColor: a.member_color || '#64748B',
    memberAvatar: a.member_avatar || '',
    type: a.type,
    entityId: a.entity_id,
    title: a.title,
    detail: a.detail,
    createdAt: a.created_at,
  }))

  // Registros recientes de tareas que se repiten varias veces al día (pañal,
  // agua, medicación…). Cada marca queda en «Realizadas» sin sacar la tarea
  // de la lista de pendientes.
  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)
  const repeatCompletions = db
    .prepare(
      `SELECT c.id AS completion_id, c.member_id, c.note, c.completed_at AS completion_at,
              t.id AS task_id, t.title, t.visibility,
              m.name AS member_name, m.color AS member_color, m.avatar AS member_avatar
       FROM completions c
       JOIN tasks t ON t.id = c.task_id
       LEFT JOIN members m ON m.id = c.member_id
       WHERE t.household_id = ? AND t.multi_per_day = 1 AND c.completed_at >= ?
       ORDER BY c.completed_at DESC LIMIT 80`,
    )
    .all(session.household_id, startOfToday.toISOString())
    .filter((row) => canSeeTask(session, { id: row.task_id, visibility: row.visibility }))
    .map((row) => ({
      id: row.completion_id,
      taskId: row.task_id,
      title: row.title,
      memberId: row.member_id,
      memberName: row.member_name || 'Alguien',
      memberColor: row.member_color || '#64748B',
      memberAvatar: row.member_avatar || '',
      note: row.note || '',
      completedAt: row.completion_at,
    }))

  const today = dateKey()
  const dueToday = tasks.filter((t) => !t.isDone && (t.state === 'today' || t.state === 'overdue'))
  const doneToday = tasks.filter((t) => t.isDone)
  const pendingItems = items.filter((i) => i.status === 'pending')
  const boughtItems = items.filter((i) => i.status === 'bought')
  const weekStart = startOfWeek()

  const taskCounts = new Map()
  for (const row of db
    .prepare(
      `SELECT member_id, COUNT(*) AS n FROM completions
       WHERE completed_at >= ? AND task_id IN (SELECT id FROM tasks WHERE household_id = ?)
       GROUP BY member_id`,
    )
    .all(weekStart, session.household_id)) {
    taskCounts.set(row.member_id, row.n)
  }
  const buyCounts = new Map()
  for (const row of db
    .prepare(
      `SELECT bought_by AS member_id, COUNT(*) AS n FROM shopping_items
       WHERE bought_at >= ? AND household_id = ? AND status = 'bought'
       GROUP BY bought_by`,
    )
    .all(weekStart, session.household_id)) {
    buyCounts.set(row.member_id, row.n)
  }

  const stats = members
    .filter((m) => m.active)
    .map((m) => ({
      memberId: m.id,
      tasks: taskCounts.get(m.id) || 0,
      purchases: buyCounts.get(m.id) || 0,
      total: (taskCounts.get(m.id) || 0) + (buyCounts.get(m.id) || 0),
    }))
    .sort((a, b) => b.total - a.total)

  const unread = activityRows.filter(
    (a) => a.member_id !== session.id && a.created_at > (session.last_seen_at || '1970-01-01T00:00:00.000Z'),
  ).length

  return {
    serverTime: nowIso(),
    today,
    weekStart,
    vapidPublicKey,
    me: memberById.get(session.id) || publicMember(session),
    household: req.household,
    members: members.filter((m) => m.active),
    formerMembers: members.filter((m) => !m.active),
    tasks,
    shopping: items,
    shopSuggestions,
    productMemory: memory.map((m) => ({ name: m.name, category: m.category, store: m.store, qty: m.qty, unit: m.unit })),
    units: UNITS,
    stores,
    categories: {
      task: householdCategories(session.household_id, 'task'),
      shop: householdCategories(session.household_id, 'shop'),
    },
    expenses,
    fixedExpenses: db
      .prepare('SELECT * FROM fixed_expenses WHERE household_id = ? AND archived = 0 ORDER BY day ASC, title ASC')
      .all(session.household_id)
      .filter((row) => canSeeFixed(session, row))
      .map((row) => serializeFixed(row, session)),
    budget: db.prepare('SELECT budget FROM households WHERE id = ?').get(session.household_id)?.budget || 0,
    plan: householdPlan(session.household_id),
    plans: publicPlans(),
    // Gastado este mes por toda la casa, privados incluidos (solo el total).
    monthSpent: db
      .prepare(`SELECT COALESCE(SUM(total), 0) AS n FROM expenses WHERE household_id = ? AND archived = 0 AND COALESCE(period, substr(created_at, 1, 7)) = ?`)
      .get(session.household_id, dateKey().slice(0, 7)).n,
    balance: pairBalances(expenseRows),
    events: db.prepare('SELECT * FROM events WHERE household_id = ? ORDER BY date ASC, time ASC').all(session.household_id).map((row) => serializeEvent(row, session)),
    meals: db
      .prepare('SELECT * FROM meals WHERE household_id = ? AND date >= ? AND date <= ? ORDER BY date ASC')
      .all(session.household_id, addDays(today, -7), addDays(today, 35))
      .map(serializeMeal),
    // Platos de otras semanas, para repetirlos con un toque.
    mealSuggestions: db
      .prepare('SELECT title, ingredients, MAX(updated_at) AS last FROM meals WHERE household_id = ? GROUP BY lower(title) ORDER BY last DESC LIMIT 40')
      .all(session.household_id)
      .map((row) => ({ title: row.title, ingredients: parseIds(row.ingredients) })),
    activity,
    repeatCompletions,
    stats,
    unread,
    summary: {
      tasksToday: dueToday.length,
      tasksDoneToday: doneToday.length,
      overdue: tasks.filter((t) => !t.isDone && t.state === 'overdue').length,
      shoppingPending: pendingItems.length,
      shoppingBought: boughtItems.length,
      expensesPending: myExpensesPending,
      totalMembers: members.filter((m) => m.active).length,
    },
  }
}

function startOfWeek() {
  const now = new Date()
  const day = now.getDay() // 0 domingo
  const diff = day === 0 ? -6 : 1 - day
  now.setDate(now.getDate() + diff)
  now.setHours(0, 0, 0, 0)
  return now.toISOString()
}

function createSession(memberId) {
  const token = crypto.randomBytes(32).toString('hex')
  db.prepare('INSERT INTO sessions (token, member_id, created_at) VALUES (?, ?, ?)').run(token, memberId, nowIso())
  return token
}

/* ---------------- SSE ---------------- */

const streams = new Map()

function broadcast(householdId) {
  const set = streams.get(householdId)
  if (!set) return
  for (const res of set) {
    try {
      res.write(`event: change\ndata: ${Date.now()}\n\n`)
    } catch {
      set.delete(res)
    }
  }
}

setInterval(() => {
  for (const set of streams.values()) {
    for (const res of set) {
      try {
        res.write(': ping\n\n')
      } catch {
        set.delete(res)
      }
    }
  }
}, 25_000).unref()

app.get('/api/events', auth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders?.()
  res.write(`event: hello\ndata: ${Date.now()}\n\n`)

  const set = streams.get(req.household.id) || new Set()
  set.add(res)
  streams.set(req.household.id, set)

  req.on('close', () => {
    set.delete(res)
    if (!set.size) streams.delete(req.household.id)
  })
})

/* ---------------- hogar y acceso ---------------- */

function householdLookup(code) {
  const household = db.prepare('SELECT * FROM households WHERE code = ?').get(String(code || '').toUpperCase())
  if (!household) return null
  const members = db
    .prepare(
      `SELECT m.*, (SELECT COUNT(*) FROM push_subscriptions ps WHERE ps.member_id = m.id) AS has_push
       FROM members m WHERE m.household_id = ? AND m.active = 1 ORDER BY m.created_at ASC`,
    )
    .all(household.id)
    .map(publicMember)
    // La pantalla pública de perfiles no necesita saber quién tiene PIN inicial.
    .map(({ mustChangePin, ...member }) => member)
  return { household: { id: household.id, name: household.name, code: household.code }, members }
}

// Límite sencillo de peticiones por IP para las rutas públicas (sin sesión).
const rateBuckets = limitStore('rate')
function rateLimit(name, max, windowMs, message) {
  return (req, res, next) => {
    const key = name + ':' + (req.ip || 'desconocida')
    const now = Date.now()
    const bucket = rateBuckets.get(key)
    if (!bucket || bucket.reset < now) {
      rateBuckets.set(key, { count: 1, reset: now + windowMs })
      return next()
    }
    bucket.count += 1
    rateBuckets.set(key, bucket)
    if (bucket.count > max) return res.status(429).json({ error: message })
    next()
  }
}

// Buscar códigos de hogar: 60 cada 10 minutos (evita probar códigos al azar).
const lookupLimit = rateLimit('lookup', 60, 10 * 60_000, 'Demasiadas búsquedas. Espera unos minutos.')
// Crear hogares: 5 al día por conexión (evita llenar la base de hogares falsos).
const setupLimit = rateLimit('setup', 5, 24 * 3600_000, 'Has creado demasiados hogares hoy. Vuelve a intentarlo mañana.')

app.get('/api/households/lookup', lookupLimit, (req, res) => {
  const found = householdLookup(req.query.code)
  if (!found) return res.status(404).json({ error: 'No encontramos un hogar con ese código.' })
  res.json(found)
})

app.post('/api/setup', setupLimit, (req, res) => {
  const householdName = clean(req.body.householdName, 60)
  const name = clean(req.body.name, 40)
  const pin = req.body.pin
  const color = COLOR_RE.test(req.body.color || '') ? req.body.color : '#2563EB'

  if (!householdName) return res.status(400).json({ error: 'Ponle un nombre a tu hogar.' })
  if (!name) return res.status(400).json({ error: 'Escribe tu nombre.' })
  if (!validPin(pin)) return res.status(400).json({ error: PIN_ERROR })

  const householdId = uid()
  const code = generateHouseholdCode()
  db.prepare('INSERT INTO households (id, name, code, created_at) VALUES (?, ?, ?, ?)').run(
    householdId,
    householdName,
    code,
    nowIso(),
  )
  const memberId = addMemberRow({ householdId, name, role: 'admin', pin, color })
  addStarterContent(householdId, memberId)
  logActivity({
    householdId,
    memberId,
    type: 'member_joined',
    title: `creó el hogar «${householdName}»`,
  })

  const session = db
    .prepare(
      `SELECT m.*, h.name AS household_name, h.code AS household_code
       FROM members m JOIN households h ON h.id = m.household_id WHERE m.id = ?`,
    )
    .get(memberId)
  const token = createSession(memberId)
  res.status(201).json({ token, code, member: publicMember(session) })
})

// Freno a quien intenta adivinar un PIN: tras 5 fallos seguidos el perfil
// queda bloqueado 5 minutos (y el bloqueo se duplica en cada racha, hasta 1 h).
const LOGIN_MAX_FAILS = 5
const LOGIN_LOCK_MS = 5 * 60_000
const LOGIN_LOCK_MAX_MS = 60 * 60_000
const loginFails = limitStore('login')

function loginLockedFor(memberId) {
  const entry = loginFails.get(memberId)
  return entry && entry.until > Date.now() ? entry.until - Date.now() : 0
}

function registerLoginFail(memberId) {
  const entry = loginFails.get(memberId) || { count: 0, until: 0, locks: 0 }
  entry.count += 1
  if (entry.count >= LOGIN_MAX_FAILS) {
    entry.until = Date.now() + Math.min(LOGIN_LOCK_MAX_MS, LOGIN_LOCK_MS * 2 ** entry.locks)
    entry.locks += 1
    entry.count = 0
  }
  loginFails.set(memberId, entry)
  return LOGIN_MAX_FAILS - entry.count
}

app.post('/api/auth/login', (req, res) => {
  const memberId = clean(req.body.memberId, 80)
  const code = clean(req.body.code, 40).toUpperCase()
  const pin = String(req.body.pin || '')
  if (!memberId || !pin) return res.status(400).json({ error: 'Elige tu perfil y escribe tu PIN.' })
  if (!code) return res.status(400).json({ error: 'Escribe el código de tu hogar.' })

  const lockedMs = loginLockedFor(memberId)
  if (lockedMs) {
    const minutes = Math.ceil(lockedMs / 60_000)
    return res.status(429).json({
      error: `Demasiados intentos. Espera ${minutes} minuto${minutes === 1 ? '' : 's'} y vuelve a probar.`,
    })
  }

  const row = db
    .prepare(
      `SELECT m.*, h.name AS household_name, h.code AS household_code
       FROM members m JOIN households h ON h.id = m.household_id
       WHERE m.id = ? AND m.active = 1 AND h.code = ?`,
    )
    .get(memberId, code)
  if (!row) return res.status(401).json({ error: 'Ese PIN no coincide. Inténtalo otra vez.' })
  if (!verifyPin(pin, row.pin_salt, row.pin_hash)) {
    const left = registerLoginFail(memberId)
    if (loginLockedFor(memberId)) {
      return res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos y vuelve a probar.' })
    }
    return res.status(401).json({
      error: `Ese PIN no coincide.${left <= 2 ? ` ${left === 1 ? 'Te queda 1 intento' : `Te quedan ${left} intentos`}.` : ' Inténtalo otra vez.'}`,
    })
  }
  loginFails.delete(memberId)
  const token = createSession(memberId)
  res.json({
    token,
    member: publicMember(row),
    household: { id: row.household_id, name: row.household_name, code: row.household_code },
  })
})

app.post('/api/auth/logout', auth, (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(req.token)
  res.json({ ok: true })
})

app.get('/api/bootstrap', auth, (req, res) => {
  res.json(bootstrap(req))
})

app.get('/api/health', (_req, res) => res.json({ ok: true, time: nowIso() }))

/* ---------------- yo ---------------- */

app.patch('/api/me', auth, (req, res) => {
  const fields = []
  const values = []
  const name = clean(req.body.name, 40)
  const color = req.body.color
  if (name) {
    fields.push('name = ?')
    values.push(name)
  }
  if (COLOR_RE.test(color || '')) {
    fields.push('color = ?')
    values.push(color)
  }
  if (typeof req.body.avatar === 'string') {
    fields.push('avatar = ?')
    values.push(clean(req.body.avatar, 16))
  }
  if (typeof req.body.pushEnabled === 'boolean') {
    fields.push('push_enabled = ?')
    values.push(req.body.pushEnabled ? 1 : 0)
  }
  if (req.body.reminderMorning !== undefined) {
    const time = String(req.body.reminderMorning || '')
    if (time && !TIME_RE.test(time)) return res.status(400).json({ error: 'Elige una hora válida para el recordatorio.' })
    fields.push('reminder_morning = ?')
    values.push(time)
  }
  if (typeof req.body.reminderEvening === 'boolean') {
    fields.push('reminder_evening = ?')
    values.push(req.body.reminderEvening ? 1 : 0)
  }
  if (req.body.pin !== undefined) {
    if (!validPin(req.body.pin)) return res.status(400).json({ error: PIN_ERROR })
    const row = db.prepare('SELECT pin_salt, pin_hash, must_change_pin FROM members WHERE id = ?').get(req.session.id)
    // Con PIN inicial la sesión ya se validó con él: no se vuelve a pedir.
    if (!row.must_change_pin && !verifyPin(String(req.body.currentPin || ''), row.pin_salt, row.pin_hash)) {
      return res.status(403).json({ error: 'El PIN actual no es correcto.' })
    }
    if (row.must_change_pin && verifyPin(req.body.pin, row.pin_salt, row.pin_hash)) {
      return res.status(400).json({ error: 'Elige un PIN distinto del inicial.' })
    }
    const { hash, salt } = hashPin(req.body.pin)
    fields.push('pin_hash = ?', 'pin_salt = ?', 'must_change_pin = 0')
    values.push(hash, salt)
    db.prepare('DELETE FROM sessions WHERE member_id = ? AND token != ?').run(req.session.id, req.token)
  }
  if (!fields.length) return res.status(400).json({ error: 'No hay cambios que guardar.' })

  values.push(req.session.id)
  db.prepare(`UPDATE members SET ${fields.join(', ')} WHERE id = ?`).run(...values)
  broadcast(req.household.id)
  res.json({ ok: true })
})

app.post('/api/activity/seen', auth, (req, res) => {
  db.prepare('UPDATE members SET last_seen_at = ? WHERE id = ?').run(nowIso(), req.session.id)
  res.json({ ok: true })
})

/* ---------------- tareas ---------------- */

function readTaskInput(body, householdId, existing = null) {
  const title = clean(body.title, 120)
  const notes = cleanMultiline(body.notes, 800)
  const category = categorySlugs(householdId, 'task').has(body.category) ? body.category : existing?.category || 'otros'
  const visibility = body.visibility === 'selected' ? 'selected' : 'all'
  const recurrence = RECURRENCES.has(body.recurrence) ? body.recurrence : 'none'
  const intervalDays = Math.min(365, Math.max(1, Number(body.intervalDays) || 1))
  const weekdayRaw = Number(body.weekday)
  const weekday = Number.isInteger(weekdayRaw) && weekdayRaw >= 0 && weekdayRaw <= 6 ? weekdayRaw : -1
  const allowNotes = body.allowNotes === true || body.allowNotes === 1 || body.allowNotes === '1'
  const multiPerDay = body.multiPerDay === true || body.multiPerDay === 1 || body.multiPerDay === '1'
  let dueDate = validDate(body.dueDate) ? body.dueDate : existing?.due_date || dateKey()
  // Una tarea semanal con día fijo se coloca automáticamente en la próxima
  // fecha que cae en ese día de la semana.
  if (recurrence === 'weekly' && weekday >= 0) {
    dueDate = upcomingWeekday(weekday, dueDate < dateKey() ? dateKey() : dueDate)
  }
  const assignedTo = clean(body.assignedTo, 80) || null
  const memberIds = Array.isArray(body.memberIds) ? [...new Set(body.memberIds.map(String))] : []
  // Turnos: lista ordenada de personas que se van pasando la tarea.
  const rotation = Array.isArray(body.rotation)
    ? [...new Set(body.rotation.map((id) => clean(id, 80)).filter(Boolean))].slice(0, 12)
    : (() => { try { return JSON.parse(existing?.rotation || '[]') } catch { return [] } })()
  const noteOptions = Array.isArray(body.noteOptions)
    ? body.noteOptions.map((option) => clean(option, 40)).filter(Boolean).slice(0, 12)
    : []
  const remindAt = TIME_RE.test(String(body.remindAt || '')) ? String(body.remindAt) : ''
  return { title, notes, category, visibility, recurrence, intervalDays, weekday, allowNotes, multiPerDay, dueDate, assignedTo, memberIds, noteOptions, rotation, remindAt }
}

// Si la hora del recordatorio ya pasó hoy, se da por enviado: así no llega
// un aviso nada más guardar la tarea.
function remindSentFor(remindAt) {
  if (!remindAt) return null
  const now = new Date()
  const [h, m] = remindAt.split(':').map(Number)
  return now.getHours() * 60 + now.getMinutes() >= h * 60 + m ? dateKey(now) : null
}

app.post('/api/tasks', auth, (req, res) => {
  const input = readTaskInput(req.body, req.household.id)
  if (!input.title) return res.status(400).json({ error: 'La tarea necesita un título.' })
  if (input.visibility === 'selected' && req.session.role !== 'admin') {
    return res.status(403).json({ error: 'Solo los administradores pueden crear tareas privadas.' })
  }
  if (input.visibility === 'selected' && input.memberIds.length === 0) {
    return res.status(400).json({ error: 'Elige al menos una persona que pueda ver la tarea.' })
  }
  const activeIds = new Set(householdMembers(req.household.id).map((m) => m.id))
  if (input.assignedTo && !activeIds.has(input.assignedTo)) input.assignedTo = null
  const members = input.memberIds.filter((id) => activeIds.has(id))
  input.rotation = input.rotation.filter((id) => activeIds.has(id))
  if (input.rotation.length < 2) input.rotation = []
  if (input.rotation.length && !isFull(req.household.id)) return res.status(402).json(upgradeError('rotation'))
  if (input.rotation.length && !input.rotation.includes(input.assignedTo)) input.assignedTo = input.rotation[0]

  const id = uid()
  db.prepare(
    `INSERT INTO tasks (id, household_id, title, notes, category, visibility, recurrence, interval_days,
      weekday, allow_notes, multi_per_day, note_options, rotation, remind_at, remind_sent, due_date, assigned_to, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    req.household.id,
    input.title,
    input.notes,
    input.category,
    input.visibility,
    input.recurrence,
    input.intervalDays,
    input.weekday,
    input.allowNotes ? 1 : 0,
    input.multiPerDay ? 1 : 0,
    JSON.stringify(input.noteOptions),
    JSON.stringify(input.rotation),
    input.remindAt,
    remindSentFor(input.remindAt),
    input.dueDate,
    input.assignedTo,
    req.session.id,
    nowIso(),
  )
  if (input.visibility === 'selected') {
    const insert = db.prepare('INSERT INTO task_members (task_id, member_id) VALUES (?, ?)')
    for (const memberId of members) insert.run(id, memberId)
  }

  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'task_created',
    entityId: id,
    title: `añadió «${input.title}»`,
    detail: input.visibility === 'selected' ? 'Tarea privada' : 'Para toda la familia',
  })

  const recipients = taskRecipients({ id, visibility: input.visibility, assigned_to: input.assignedTo }, req.session)
  notifyHouseholdMembers(recipients, {
    title: 'Nueva tarea en casa',
    body: `${req.session.name} añadió «${input.title}»${input.dueDate === dateKey() ? ' para hoy' : ''}.`,
    url: '/tareas',
    tag: `task-${id}`,
  })
  broadcast(req.household.id)
  res.status(201).json({ ok: true, id })
})

app.patch('/api/tasks/:id', auth, (req, res) => {
  const task = db
    .prepare('SELECT * FROM tasks WHERE id = ? AND household_id = ? AND archived = 0')
    .get(req.params.id, req.household.id)
  if (!task) return res.status(404).json({ error: 'Esa tarea ya no existe.' })
  if (req.session.role !== 'admin' && task.created_by !== req.session.id) {
    return res.status(403).json({ error: 'No puedes editar esta tarea.' })
  }
  const input = readTaskInput(req.body, req.household.id, task)
  if (!input.title) return res.status(400).json({ error: 'La tarea necesita un título.' })
  if (input.visibility === 'selected' && req.session.role !== 'admin') {
    return res.status(403).json({ error: 'Solo los administradores pueden crear tareas privadas.' })
  }
  if (input.visibility === 'selected' && input.memberIds.length === 0) {
    return res.status(400).json({ error: 'Elige al menos una persona que pueda ver la tarea.' })
  }
  const activeIds = new Set(householdMembers(req.household.id).map((m) => m.id))
  const members = input.memberIds.filter((id) => activeIds.has(id))
  let assignedTo = input.assignedTo && activeIds.has(input.assignedTo) ? input.assignedTo : null
  let rotation = input.rotation.filter((id) => activeIds.has(id))
  if (rotation.length < 2) rotation = []
  if (rotation.length && !isFull(req.household.id)) return res.status(402).json(upgradeError('rotation'))
  if (rotation.length && !rotation.includes(assignedTo)) assignedTo = rotation[0]

  db.prepare(
    `UPDATE tasks SET title=?, notes=?, category=?, visibility=?, recurrence=?, interval_days=?,
      weekday=?, allow_notes=?, multi_per_day=?, note_options=?, rotation=?, remind_at=?, remind_sent=?, due_date=?, assigned_to=?, archived=0 WHERE id=?`,
  ).run(
    input.title,
    input.notes,
    input.category,
    input.visibility,
    input.recurrence,
    input.intervalDays,
    input.weekday,
    input.allowNotes ? 1 : 0,
    input.multiPerDay ? 1 : 0,
    JSON.stringify(input.noteOptions),
    JSON.stringify(rotation),
    input.remindAt,
    remindSentFor(input.remindAt),
    input.dueDate,
    assignedTo,
    task.id,
  )
  db.prepare('DELETE FROM task_members WHERE task_id = ?').run(task.id)
  if (input.visibility === 'selected') {
    const insert = db.prepare('INSERT INTO task_members (task_id, member_id) VALUES (?, ?)')
    for (const memberId of members) insert.run(task.id, memberId)
  }
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'task_updated',
    entityId: task.id,
    title: `actualizó «${input.title}»`,
  })
  broadcast(req.household.id)
  res.json({ ok: true })
})

app.delete('/api/tasks/:id', auth, (req, res) => {
  const task = db
    .prepare('SELECT * FROM tasks WHERE id = ? AND household_id = ?')
    .get(req.params.id, req.household.id)
  if (!task) return res.status(404).json({ error: 'Esa tarea ya no existe.' })
  if (req.session.role !== 'admin' && task.created_by !== req.session.id) {
    return res.status(403).json({ error: 'No puedes eliminar esta tarea.' })
  }
  db.prepare('UPDATE tasks SET archived = 1 WHERE id = ?').run(task.id)
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'task_deleted',
    entityId: task.id,
    title: `eliminó «${task.title}»`,
  })
  broadcast(req.household.id)
  res.json({ ok: true })
})

app.post('/api/tasks/:id/complete', auth, (req, res) => {
  const task = db
    .prepare('SELECT * FROM tasks WHERE id = ? AND household_id = ? AND archived = 0')
    .get(req.params.id, req.household.id)
  if (!task) return res.status(404).json({ error: 'Esa tarea ya no existe.' })
  if (!canSeeTask(req.session, task)) {
    return res.status(403).json({ error: 'Esta tarea no está disponible para tu perfil.' })
  }
  const today = dateKey()
  const note = cleanMultiline(req.body?.note, 300)
  const multiPerDay = Boolean(task.multi_per_day)
  if (!multiPerDay) {
    if (task.recurrence === 'none' && task.completed_at) {
      return res.status(409).json({ error: 'Esta tarea ya está completada.' })
    }
    if (task.recurrence !== 'none' && task.completed_at && dateKey(new Date(task.completed_at)) === today) {
      return res.status(409).json({ error: 'Ya la completaste hoy. ¡Buen trabajo!' })
    }
  }

  const prevDue = task.due_date || today
  const nextDate = multiPerDay
    ? task.due_date
    : task.recurrence === 'none'
      ? task.due_date
      : nextDue(prevDue < today ? today : prevDue, task.recurrence, task.interval_days, task.weekday)

  // Por turnos: al completarla pasa a la siguiente persona de la lista.
  let rotation = []
  try {
    rotation = JSON.parse(task.rotation || '[]')
  } catch {
    rotation = []
  }
  const activeIds = new Set(householdMembers(req.household.id).map((m) => m.id))
  rotation = Array.isArray(rotation) ? rotation.filter((id) => activeIds.has(id)) : []
  let nextAssigned = task.assigned_to
  if (!multiPerDay && rotation.length > 1) {
    const idx = rotation.indexOf(task.assigned_to)
    nextAssigned = rotation[(idx + 1) % rotation.length]
  }
  db.prepare('UPDATE tasks SET completed_by = ?, completed_at = ?, due_date = ?, assigned_to = ? WHERE id = ?').run(
    req.session.id,
    nowIso(),
    nextDate,
    nextAssigned,
    task.id,
  )
  db.prepare(
    'INSERT INTO completions (id, task_id, member_id, completed_at, due_before, note, assigned_before) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(uid(), task.id, req.session.id, nowIso(), prevDue, note, task.assigned_to)

  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'task_completed',
    entityId: task.id,
    title: `completó «${task.title}»`,
    detail: note || (multiPerDay ? 'Registro repetible' : task.recurrence !== 'none' ? 'Tarea periódica' : ''),
  })

  const recipients = taskRecipients(task, req.session)
  notifyHouseholdMembers(recipients, {
    title: 'Tarea completada',
    body: `${req.session.name} completó «${task.title}».${note ? ` Nota: ${note}` : ''}`,
    url: '/tareas',
    tag: `task-${task.id}-done`,
  })
  broadcast(req.household.id)
  res.json({ ok: true, nextDue: nextDate, repeat: multiPerDay })
})

app.post('/api/tasks/:id/undo', auth, (req, res) => {
  const task = db
    .prepare('SELECT * FROM tasks WHERE id = ? AND household_id = ?')
    .get(req.params.id, req.household.id)
  if (!task) return res.status(404).json({ error: 'Esa tarea ya no existe.' })
  if (req.session.role !== 'admin' && task.completed_by !== req.session.id) {
    return res.status(403).json({ error: 'Solo quien la completó puede deshacerlo.' })
  }
  const last = db
    .prepare('SELECT * FROM completions WHERE task_id = ? ORDER BY completed_at DESC LIMIT 1')
    .get(task.id)

  if (task.multi_per_day) {
    if (last) db.prepare('DELETE FROM completions WHERE id = ?').run(last.id)
    const prev = db
      .prepare('SELECT * FROM completions WHERE task_id = ? ORDER BY completed_at DESC LIMIT 1')
      .get(task.id)
    db.prepare('UPDATE tasks SET completed_by = ?, completed_at = ?, due_date = ? WHERE id = ?').run(
      prev?.member_id || null,
      prev?.completed_at || null,
      task.due_date,
      task.id,
    )
  } else {
    db.prepare('UPDATE tasks SET completed_by = NULL, completed_at = NULL, due_date = ?, assigned_to = ? WHERE id = ?').run(
      task.recurrence === 'none' ? task.due_date : last?.due_before || task.due_date || dateKey(),
      // Deshacer también devuelve el turno a quien le tocaba.
      last && parseIds(task.rotation).length > 1 ? last.assigned_before : task.assigned_to,
      task.id,
    )
    if (last) db.prepare('DELETE FROM completions WHERE id = ?').run(last.id)
  }

  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'task_undone',
    entityId: task.id,
    title: `deshizo «${task.title}»`,
  })
  broadcast(req.household.id)
  res.json({ ok: true })
})

/* ---------------- compras ---------------- */

function readStores(body, fallbackStore = '') {
  const list = Array.isArray(body.stores)
    ? body.stores.map((s) => clean(s, 60)).filter(Boolean)
    : []
  const unique = [...new Set(list)].slice(0, 12)
  if (!unique.length && fallbackStore) unique.push(clean(fallbackStore, 60))
  return unique
}

// Nombres pendientes en minúsculas. Se compara en JavaScript porque lower()
// de SQLite no convierte letras con tilde ni la ñ («PAÑALES» ≠ «pañales»).
const nameKey = (name) => String(name).toLocaleLowerCase('es')
function pendingNameKeys(householdId, exceptId = null) {
  return new Set(
    db
      .prepare("SELECT id, name FROM shopping_items WHERE household_id = ? AND status = 'pending'")
      .all(householdId)
      .filter((row) => row.id !== exceptId)
      .map((row) => nameKey(row.name)),
  )
}

// Lee un producto de la petición. La cantidad llega como número y unidad
// (qty, unit) o, en clientes antiguos, como texto («2 L»). Sin categoría o
// sin tienda, se usa lo que recuerda el hogar o el diccionario.
function readShopItem(source, householdId, shopSlugs) {
  const name = clean(source.name, 90)
  let qty
  let unit
  if (source.qty !== undefined || source.unit !== undefined) {
    qty = cleanQty(source.qty)
    unit = normUnit(source.unit) || 'ud'
  } else {
    const parsed = parseQuantityText(clean(source.quantity, 30))
    qty = parsed.qty
    unit = parsed.unit
  }
  const memory = productMemory(householdId, name)
  const category = shopSlugs.has(source.category) ? source.category : guessCategory(householdId, name, shopSlugs)
  let stores = readStores(source, clean(source.store, 60))
  if (!stores.length && source.stores === undefined && memory?.store) stores = [memory.store]
  return { name, qty, unit, quantity: formatQuantity(qty, unit), category, stores, store: stores[0] || '' }
}

function insertShopItem(householdId, memberId, item, { note = '', priority = 0 } = {}) {
  const id = item.id || uid()
  db.prepare(
    `INSERT INTO shopping_items (id, household_id, name, quantity, qty, unit, category, store, stores, note, priority, added_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, householdId, item.name, item.quantity, item.qty, item.unit, item.category, item.store, JSON.stringify(item.stores), note, priority, memberId, nowIso())
  rememberStores(householdId, item.stores)
  rememberProduct(householdId, item, { count: true })
  return id
}

app.post('/api/shopping', auth, (req, res) => {
  const item = readShopItem(req.body || {}, req.household.id, categorySlugs(req.household.id, 'shop'))
  if (!item.name) return res.status(400).json({ error: '¿Qué hay que comprar?' })
  if (pendingNameKeys(req.household.id).has(nameKey(item.name))) {
    return res.status(409).json({ error: `«${item.name}» ya está en la lista.` })
  }
  const id = insertShopItem(req.household.id, req.session.id, item, {
    note: clean(req.body.note, 160),
    priority: req.body.priority ? 1 : 0,
  })

  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'item_added',
    entityId: id,
    title: `añadió «${item.name}» a la compra`,
  })
  const recipients = householdMembers(req.household.id)
    .map((m) => m.id)
    .filter((id2) => id2 !== req.session.id)
  notifyHouseholdMembers(recipients, {
    title: 'Añadido a la lista',
    body: `${req.session.name} añadió «${item.name}»${item.quantity ? ` (${item.quantity})` : ''}.`,
    url: '/compras',
    tag: `shop-${id}`,
  })
  broadcast(req.household.id)
  res.status(201).json({ ok: true, id, category: item.category })
})

app.post('/api/shopping/bulk', auth, (req, res) => {
  const raw = Array.isArray(req.body?.items) ? req.body.items : Array.isArray(req.body?.names) ? req.body.names : []
  const shopSlugs = categorySlugs(req.household.id, 'shop')
  const seen = new Set()
  const items = []
  for (const entry of raw) {
    const source = typeof entry === 'string' ? { name: entry } : entry || {}
    const item = readShopItem(source, req.household.id, shopSlugs)
    const key = nameKey(item.name)
    if (!item.name || seen.has(key)) continue
    seen.add(key)
    item.id = clientId(source.id)
    // Ya enviado antes (reintento sin conexión): no se vuelve a añadir.
    if (item.id && db.prepare('SELECT 1 FROM shopping_items WHERE id = ?').get(item.id)) continue
    items.push(item)
    if (items.length >= 30) break
  }
  if (!items.length) {
    if (raw.some((entry) => clientId(entry?.id))) return res.json({ ok: true, count: 0, skipped: raw.length })
    return res.status(400).json({ error: 'Escribe al menos un producto.' })
  }

  // Evita duplicados con lo que ya está pendiente en la lista.
  const pendingNames = pendingNameKeys(req.household.id)
  const newItems = items.filter((item) => !pendingNames.has(nameKey(item.name)))
  if (!newItems.length) {
    return res.status(409).json({ error: items.length === 1 ? `«${items[0].name}» ya está en la lista.` : 'Esos productos ya están en la lista.' })
  }
  for (const item of newItems) insertShopItem(req.household.id, req.session.id, item)

  const names = newItems.map((item) => item.name)
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'item_added',
    title: newItems.length === 1 ? `añadió «${names[0]}» a la compra` : `añadió ${newItems.length} productos a la compra`,
    detail: newItems.length === 1 ? '' : names.slice(0, 3).join(', ') + (names.length > 3 ? '…' : ''),
  })
  const recipients = householdMembers(req.household.id)
    .map((m) => m.id)
    .filter((id2) => id2 !== req.session.id)
  notifyHouseholdMembers(recipients, {
    title: 'Añadido a la lista',
    body: `${req.session.name} añadió ${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}.`,
    url: '/compras',
    tag: `shop-bulk-${Date.now()}`,
  })
  broadcast(req.household.id)
  res.status(201).json({ ok: true, count: newItems.length, skipped: items.length - newItems.length })
})

app.patch('/api/shopping/:id', auth, (req, res) => {
  const item = db
    .prepare('SELECT * FROM shopping_items WHERE id = ? AND household_id = ?')
    .get(req.params.id, req.household.id)
  if (!item) return res.status(404).json({ error: 'Ese producto ya no está en la lista.' })
  const name = clean(req.body.name, 90) || item.name
  if (item.status === 'pending' && nameKey(name) !== nameKey(item.name) && pendingNameKeys(req.household.id, item.id).has(nameKey(name))) {
    return res.status(409).json({ error: `«${name}» ya está en la lista.` })
  }
  let qty = item.qty || 1
  let unit = item.unit || 'ud'
  if (req.body.qty !== undefined || req.body.unit !== undefined) {
    if (req.body.qty !== undefined) qty = cleanQty(req.body.qty, qty)
    if (req.body.unit !== undefined) unit = normUnit(req.body.unit) || unit
  } else if (req.body.quantity !== undefined) {
    const parsed = parseQuantityText(clean(req.body.quantity, 30))
    qty = parsed.qty
    unit = parsed.unit
  }
  const quantity = formatQuantity(qty, unit)
  const category = categorySlugs(req.household.id, 'shop').has(req.body.category) ? req.body.category : item.category
  let stores
  let store
  if (req.body.stores !== undefined || req.body.store !== undefined) {
    stores = readStores(req.body, item.store)
    store = stores[0] || ''
  } else {
    try {
      stores = JSON.parse(item.stores || '[]')
    } catch {
      stores = []
    }
    if (!Array.isArray(stores)) stores = []
    store = stores[0] || item.store || ''
  }
  const note = req.body.note !== undefined ? clean(req.body.note, 160) : item.note
  const priority = req.body.priority !== undefined ? (req.body.priority ? 1 : 0) : item.priority
  db.prepare('UPDATE shopping_items SET name=?, quantity=?, qty=?, unit=?, category=?, store=?, stores=?, note=?, priority=? WHERE id=?').run(
    name,
    quantity,
    qty,
    unit,
    category,
    store,
    JSON.stringify(stores),
    note,
    priority,
    item.id,
  )
  rememberStores(req.household.id, stores)
  // Lo corregido se recuerda para la próxima vez que se añada este producto.
  rememberProduct(req.household.id, { name, category, store, qty, unit })
  broadcast(req.household.id)
  res.json({ ok: true })
})

app.post('/api/shopping/:id/buy', auth, (req, res) => {
  const item = db
    .prepare('SELECT * FROM shopping_items WHERE id = ? AND household_id = ?')
    .get(req.params.id, req.household.id)
  if (!item) return res.status(404).json({ error: 'Ese producto ya no está en la lista.' })
  if (item.status === 'bought') return res.status(409).json({ error: 'Ya está comprado.' })
  // Desde el modo «De compras» llegan además las unidades cogidas y el precio pagado.
  const qty = Number(req.body?.qty)
  if (qty > 0 && qty <= 1000) db.prepare('UPDATE shopping_items SET qty = ? WHERE id = ?').run(Math.round(qty * 100) / 100, item.id)
  if (req.body?.price !== undefined && req.body?.store) {
    recordObservedPrice({ householdId: req.household.id, store: clean(req.body.store, 60), name: item.name, price: req.body.price })
  }
  db.prepare("UPDATE shopping_items SET status='bought', bought_by=?, bought_at=? WHERE id=?").run(
    req.session.id,
    nowIso(),
    item.id,
  )
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'item_bought',
    entityId: item.id,
    title: `compró «${item.name}»`,
  })
  // En el modo «De compras» no se avisa producto a producto: se avisa al terminar.
  if (!req.body?.quiet) {
    const recipients = householdMembers(req.household.id)
      .map((m) => m.id)
      .filter((id2) => id2 !== req.session.id)
    notifyHouseholdMembers(recipients, {
      title: 'Compra hecha',
      body: `${req.session.name} compró «${item.name}».`,
      url: '/compras',
      tag: `shop-${item.id}-done`,
    })
  }
  broadcast(req.household.id)
  res.json({ ok: true })
})

// Fin del modo «De compras»: un solo aviso a la casa con el resumen.
app.post('/api/shopping/trip', auth, (req, res) => {
  const store = clean(req.body?.store, 60)
  const count = Math.max(0, Math.round(Number(req.body?.count) || 0))
  const total = Math.max(0, Math.round((Number(req.body?.total) || 0) * 100) / 100)
  if (!store || !count) return res.status(400).json({ error: 'No hay nada que avisar.' })
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'item_bought',
    title: `hizo la compra en ${store}: ${count} producto${count === 1 ? '' : 's'}`,
    detail: total ? `${total.toFixed(2)} €` : '',
  })
  const recipients = householdMembers(req.household.id).map((m) => m.id).filter((id2) => id2 !== req.session.id)
  notifyHouseholdMembers(recipients, {
    title: 'Compra hecha',
    body: `${req.session.name} ha comprado ${count} producto${count === 1 ? '' : 's'} en ${store}${total ? ` (${total.toFixed(2).replace('.', ',')} €)` : ''}.`,
    url: '/compras',
    tag: `trip-${Date.now()}`,
  })
  broadcast(req.household.id)
  res.json({ ok: true })
})

app.post('/api/shopping/:id/undo', auth, (req, res) => {
  const item = db
    .prepare('SELECT * FROM shopping_items WHERE id = ? AND household_id = ?')
    .get(req.params.id, req.household.id)
  if (!item) return res.status(404).json({ error: 'Ese producto ya no está en la lista.' })
  db.prepare("UPDATE shopping_items SET status='pending', bought_by=NULL, bought_at=NULL WHERE id=?").run(item.id)
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'item_undone',
    entityId: item.id,
    title: `devolvió «${item.name}» a la lista`,
  })
  broadcast(req.household.id)
  res.json({ ok: true })
})

app.delete('/api/shopping/:id', auth, (req, res) => {
  const item = db
    .prepare('SELECT * FROM shopping_items WHERE id = ? AND household_id = ?')
    .get(req.params.id, req.household.id)
  if (!item) return res.status(404).json({ error: 'Ese producto ya no está en la lista.' })
  if (req.session.role !== 'admin' && item.added_by !== req.session.id) {
    return res.status(403).json({ error: 'Solo quien lo añadió o un administrador puede quitarlo.' })
  }
  db.prepare('DELETE FROM shopping_items WHERE id = ?').run(item.id)
  broadcast(req.household.id)
  res.json({ ok: true })
})

app.post('/api/shopping/clear-bought', auth, (req, res) => {
  const result = db
    .prepare("DELETE FROM shopping_items WHERE household_id = ? AND status = 'bought'")
    .run(req.household.id)
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'items_cleared',
    title: `vació ${result.changes} producto(s) comprado(s)`,
  })
  broadcast(req.household.id)
  res.json({ ok: true, cleared: result.changes })
})

/* ---------------- categorías y tiendas (solo admin) ---------------- */

app.post('/api/categories', auth, adminOnly, (req, res) => {
  const kind = String(req.body?.kind || '')
  const label = clean(req.body?.label, 40)
  if (!CATEGORY_KINDS.has(kind)) return res.status(400).json({ error: 'Tipo de categoría no válido.' })
  if (!label) return res.status(400).json({ error: 'Escribe el nombre de la categoría.' })
  const existing = householdCategories(req.household.id, kind)
  if (existing.some((c) => c.label.toLocaleLowerCase('es') === label.toLocaleLowerCase('es'))) {
    return res.status(409).json({ error: `Ya existe la categoría «${label}».` })
  }
  const slug = 'c_' + crypto.randomBytes(5).toString('hex')
  const emoji = clean(req.body?.emoji, 8) || (kind === 'shop' ? '🛒' : '📌')
  db.prepare('INSERT INTO categories (id, household_id, kind, slug, label, emoji, position) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    uid(), req.household.id, kind, slug, label, emoji, existing.length,
  )
  broadcast(req.household.id)
  res.status(201).json({ ok: true, slug })
})

app.patch('/api/categories/:id', auth, adminOnly, (req, res) => {
  const category = db.prepare('SELECT * FROM categories WHERE id = ? AND household_id = ?').get(req.params.id, req.household.id)
  if (!category) return res.status(404).json({ error: 'Esa categoría ya no existe.' })
  const label = clean(req.body?.label, 40) || category.label
  const emoji = req.body?.emoji !== undefined ? clean(req.body.emoji, 8) : category.emoji
  const duplicate = householdCategories(req.household.id, category.kind).some(
    (c) => c.id !== category.id && c.label.toLocaleLowerCase('es') === label.toLocaleLowerCase('es'),
  )
  if (duplicate) return res.status(409).json({ error: `Ya existe la categoría «${label}».` })
  db.prepare('UPDATE categories SET label = ?, emoji = ? WHERE id = ?').run(label, emoji, category.id)
  broadcast(req.household.id)
  res.json({ ok: true })
})

// Al borrar una categoría, sus tareas o productos pasan a «Otros».
app.delete('/api/categories/:id', auth, adminOnly, (req, res) => {
  const category = db.prepare('SELECT * FROM categories WHERE id = ? AND household_id = ?').get(req.params.id, req.household.id)
  if (!category) return res.status(404).json({ error: 'Esa categoría ya no existe.' })
  if (category.slug === 'otros') return res.status(400).json({ error: '«Otros» no se puede borrar: ahí van las cosas sin categoría.' })
  const table = category.kind === 'task' ? 'tasks' : 'shopping_items'
  const moved = db
    .prepare(`UPDATE ${table} SET category = 'otros' WHERE household_id = ? AND category = ?`)
    .run(req.household.id, category.slug).changes
  db.prepare('DELETE FROM categories WHERE id = ?').run(category.id)
  broadcast(req.household.id)
  res.json({ ok: true, moved })
})

function readStoreName(value) {
  return clean(value, 60)
}

app.post('/api/stores', auth, adminOnly, (req, res) => {
  const name = readStoreName(req.body?.name)
  if (!name) return res.status(400).json({ error: 'Escribe el nombre de la tienda.' })
  rememberStores(req.household.id, [name])
  broadcast(req.household.id)
  res.status(201).json({ ok: true })
})

// Renombrar una tienda también la cambia en todos los productos que la usan.
app.patch('/api/stores', auth, adminOnly, (req, res) => {
  const from = readStoreName(req.body?.from)
  const to = readStoreName(req.body?.to)
  if (!from || !to) return res.status(400).json({ error: 'Escribe el nuevo nombre de la tienda.' })
  const changed = rewriteStores(req.household.id, (list) => [...new Set(list.map((s) => (s === from ? to : s)))])
  db.prepare('DELETE FROM stores WHERE household_id = ? AND name = ?').run(req.household.id, from)
  rememberStores(req.household.id, [to])
  broadcast(req.household.id)
  res.json({ ok: true, changed })
})

app.delete('/api/stores', auth, adminOnly, (req, res) => {
  const name = readStoreName(req.body?.name)
  if (!name) return res.status(400).json({ error: 'Falta la tienda.' })
  const changed = rewriteStores(req.household.id, (list) => list.filter((s) => s !== name))
  db.prepare('DELETE FROM stores WHERE household_id = ? AND name = ?').run(req.household.id, name)
  broadcast(req.household.id)
  res.json({ ok: true, changed })
})

// Aplica un cambio a la lista de tiendas de cada producto del hogar.
function rewriteStores(householdId, change) {
  const rows = db.prepare('SELECT id, store, stores FROM shopping_items WHERE household_id = ?').all(householdId)
  const update = db.prepare('UPDATE shopping_items SET stores = ?, store = ? WHERE id = ?')
  let changed = 0
  for (const row of rows) {
    let list
    try {
      list = JSON.parse(row.stores || '[]')
    } catch {
      list = []
    }
    if (!Array.isArray(list)) list = []
    if (!list.length && row.store) list = [row.store]
    const next = change(list)
    if (JSON.stringify(next) === JSON.stringify(list) && (next[0] || '') === (row.store || '')) continue
    update.run(JSON.stringify(next), next[0] || '', row.id)
    changed += 1
  }
  return changed
}

/* ---------------- gastos y facturas ---------------- */

function readExpenseInput(body, existing = null) {
  const title = clean(body.title, 120)
  const total = Number.isFinite(Number(body.total)) ? Math.max(0, Number(body.total)) : existing?.total || 0
  const recurring = Boolean(body.recurring)
  const cycleLabel = clean(body.cycleLabel, 60)
  const splitMode = body.splitMode === 'amount' ? 'amount' : 'percent'
  const visibility = body.visibility === 'selected' ? 'selected' : 'all'
  const rawSplits = Array.isArray(body.splits) ? body.splits : []
  const splits = []
  const seen = new Set()
  for (const raw of rawSplits) {
    const memberId = clean(raw?.memberId, 80)
    if (!memberId || seen.has(memberId)) continue
    const value = Math.max(0, Number(raw?.value) || 0)
    seen.add(memberId)
    splits.push({ memberId, value })
  }
  // Sin «paidBy» en la petición se conserva el que hubiera; '' lo quita.
  const paidBy = body.paidBy === undefined ? existing?.paid_by || null : clean(body.paidBy, 80) || null
  return { title, total, recurring, cycleLabel, splitMode, visibility, splits, paidBy }
}

function validateExpenseSplit(input) {
  const sum = input.splits.reduce((acc, split) => acc + split.value, 0)
  if (input.splitMode === 'percent' && Math.abs(sum - 100) > 0.02) {
    return `El reparto por porcentaje debe sumar 100% (ahora suma ${sum.toFixed(1)}%).`
  }
  if (input.splitMode === 'amount' && Math.abs(sum - input.total) > 0.02) {
    return `La suma de las partes (${sum.toFixed(2)} €) debe igualar el importe total (${input.total.toFixed(2)} €).`
  }
  return null
}

function persistExpense(input, householdId, createdBy, existingId = null, newId = null) {
  const activeIds = new Set(householdMembers(householdId).map((m) => m.id))
  const id = existingId || newId || uid()
  // Al editar, quien sigue participando conserva su estado de pago.
  const previousPaid = new Map(
    existingId ? expenseSplitRows(existingId).map((row) => [row.member_id, { paid: row.paid, paidAt: row.paid_at }]) : [],
  )
  // Alguien que ya no vive en casa conserva su parte en los gastos donde ya
  // estaba (si no, el reparto dejaría de sumar el total).
  const splits = input.splits.filter((split) => activeIds.has(split.memberId) || previousPaid.has(split.memberId))
  const previousPayer = existingId ? db.prepare('SELECT paid_by FROM expenses WHERE id = ?').get(existingId)?.paid_by : null
  const paidBy = input.paidBy && (activeIds.has(input.paidBy) || input.paidBy === previousPayer) ? input.paidBy : null
  if (existingId) {
    db.prepare(
      `UPDATE expenses SET title=?, total=?, recurring=?, cycle_label=?, split_mode=?, visibility=?, paid_by=?, archived=0 WHERE id=?`,
    ).run(input.title, input.total, input.recurring ? 1 : 0, input.cycleLabel, input.splitMode, input.visibility, paidBy, id)
    db.prepare('DELETE FROM expense_splits WHERE expense_id = ?').run(id)
  } else {
    db.prepare(
      `INSERT INTO expenses (id, household_id, title, total, recurring, cycle_label, split_mode, visibility, paid_by, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, householdId, input.title, input.total, input.recurring ? 1 : 0, input.cycleLabel, input.splitMode, input.visibility, paidBy, createdBy, nowIso())
    db.prepare('UPDATE expenses SET period = ? WHERE id = ?').run(dateKey().slice(0, 7), id)
  }
  const insertSplit = db.prepare('INSERT INTO expense_splits (expense_id, member_id, value, paid, paid_at) VALUES (?, ?, ?, ?, ?)')
  for (const split of splits) {
    const prev = previousPaid.get(split.memberId)
    // La parte de quien pagó el gasto cuenta como pagada.
    const isPayer = split.memberId === paidBy
    const paid = isPayer || Boolean(prev?.paid)
    insertSplit.run(id, split.memberId, split.value, paid ? 1 : 0, paid ? prev?.paidAt || nowIso() : null)
  }
  return id
}

/* ---- balance: quién debe a quién ---- */

// Deudas por parejas ya compensadas, en céntimos, a partir de las partes sin
// pagar de los gastos que tienen pagador. `items` son las partes que se
// marcarían como pagadas al saldar esa pareja.
function pairBalances(expenseRows) {
  const owe = new Map() // "deudor|acreedor" → céntimos
  for (const expense of expenseRows) {
    if (!expense.paid_by) continue
    for (const split of expenseSplitRows(expense.id)) {
      if (split.paid || split.member_id === expense.paid_by) continue
      const key = `${split.member_id}|${expense.paid_by}`
      owe.set(key, (owe.get(key) || 0) + Math.round(expenseEuro(expense.split_mode, expense.total, split.value) * 100))
    }
  }
  const pairs = []
  const done = new Set()
  for (const key of owe.keys()) {
    const [a, b] = key.split('|')
    const pairKey = [a, b].sort().join('|')
    if (done.has(pairKey)) continue
    done.add(pairKey)
    const net = (owe.get(`${a}|${b}`) || 0) - (owe.get(`${b}|${a}`) || 0)
    if (net > 0) pairs.push({ from: a, to: b, amount: net / 100 })
    else if (net < 0) pairs.push({ from: b, to: a, amount: -net / 100 })
  }
  return pairs.sort((x, y) => y.amount - x.amount)
}

// Partes pendientes entre dos personas, en los dos sentidos.
function pairPendingSplits(householdId, x, y) {
  return db
    .prepare(
      `SELECT s.expense_id, s.member_id, s.value, e.title, e.total, e.split_mode, e.paid_by
       FROM expense_splits s JOIN expenses e ON e.id = s.expense_id
       WHERE e.household_id = ? AND e.archived = 0 AND s.paid = 0
         AND ((s.member_id = ? AND e.paid_by = ?) OR (s.member_id = ? AND e.paid_by = ?))`,
    )
    .all(householdId, x, y, y, x)
}

app.post('/api/expenses', auth, (req, res) => {
  const newId = clientId(req.body?.id)
  if (newId && db.prepare('SELECT 1 FROM expenses WHERE id = ?').get(newId)) return res.json({ ok: true, id: newId })
  const input = readExpenseInput(req.body)
  if (!input.title) return res.status(400).json({ error: 'Ponle un concepto al gasto.' })
  if (input.total <= 0) return res.status(400).json({ error: 'El importe total debe ser mayor que cero.' })
  if (input.splits.length === 0) return res.status(400).json({ error: 'Elige al menos una persona que participe.' })
  if (input.visibility === 'selected' && req.session.role !== 'admin') {
    return res.status(403).json({ error: 'Solo los administradores pueden crear gastos privados.' })
  }
  const sumError = validateExpenseSplit(input)
  if (sumError) return res.status(400).json({ error: sumError })

  const id = persistExpense(input, req.household.id, req.session.id, null, newId)
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'expense_created',
    entityId: id,
    title: `añadió el gasto «${input.title}»`,
    detail: `${Number(input.total).toFixed(2)} €`,
  })
  const recipients = expenseRecipients({ id, visibility: input.visibility }, req.session)
  notifyHouseholdMembers(recipients, {
    title: 'Nuevo gasto en casa',
    body: `${req.session.name} añadió «${input.title}» (${Number(input.total).toFixed(2)} €).`,
    url: '/gastos',
    tag: `expense-${id}`,
  })
  broadcast(req.household.id)
  res.status(201).json({ ok: true, id })
})

app.patch('/api/expenses/:id', auth, (req, res) => {
  const expense = db
    .prepare('SELECT * FROM expenses WHERE id = ? AND household_id = ? AND archived = 0')
    .get(req.params.id, req.household.id)
  if (!expense) return res.status(404).json({ error: 'Ese gasto ya no existe.' })
  if (req.session.role !== 'admin' && expense.created_by !== req.session.id) {
    return res.status(403).json({ error: 'No puedes editar este gasto.' })
  }
  const input = readExpenseInput(req.body, expense)
  if (!input.title) return res.status(400).json({ error: 'Ponle un concepto al gasto.' })
  if (input.total <= 0) return res.status(400).json({ error: 'El importe total debe ser mayor que cero.' })
  if (input.splits.length === 0) return res.status(400).json({ error: 'Elige al menos una persona que participe.' })
  if (input.visibility === 'selected' && req.session.role !== 'admin') {
    return res.status(403).json({ error: 'Solo los administradores pueden crear gastos privados.' })
  }
  const sumError = validateExpenseSplit(input)
  if (sumError) return res.status(400).json({ error: sumError })

  persistExpense(input, req.household.id, expense.created_by, expense.id)
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'expense_updated',
    entityId: expense.id,
    title: `actualizó el gasto «${input.title}»`,
    detail: `${Number(input.total).toFixed(2)} €`,
  })
  broadcast(req.household.id)
  res.json({ ok: true })
})

app.delete('/api/expenses/:id', auth, (req, res) => {
  const expense = db
    .prepare('SELECT * FROM expenses WHERE id = ? AND household_id = ?')
    .get(req.params.id, req.household.id)
  if (!expense) return res.status(404).json({ error: 'Ese gasto ya no existe.' })
  if (req.session.role !== 'admin' && expense.created_by !== req.session.id) {
    return res.status(403).json({ error: 'No puedes eliminar este gasto.' })
  }
  db.prepare('UPDATE expenses SET archived = 1 WHERE id = ?').run(expense.id)
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'expense_deleted',
    entityId: expense.id,
    title: `eliminó el gasto «${expense.title}»`,
  })
  broadcast(req.household.id)
  res.json({ ok: true })
})

app.post('/api/expenses/:id/paid', auth, (req, res) => {
  const expense = db
    .prepare('SELECT * FROM expenses WHERE id = ? AND household_id = ? AND archived = 0')
    .get(req.params.id, req.household.id)
  if (!expense) return res.status(404).json({ error: 'Ese gasto ya no existe.' })
  if (!canSeeExpense(req.session, expense)) {
    return res.status(403).json({ error: 'Este gasto no está disponible para tu perfil.' })
  }
  const memberId = clean(req.body.memberId, 80)
  const paid = Boolean(req.body.paid)
  const split = db
    .prepare('SELECT * FROM expense_splits WHERE expense_id = ? AND member_id = ?')
    .get(expense.id, memberId)
  if (!split) return res.status(404).json({ error: 'Esa persona no participa en este gasto.' })
  if (memberId !== req.session.id && req.session.role !== 'admin') {
    return res.status(403).json({ error: 'Solo puedes marcar tu propia parte como pagada.' })
  }

  db.prepare('UPDATE expense_splits SET paid = ?, paid_at = ? WHERE expense_id = ? AND member_id = ?').run(
    paid ? 1 : 0,
    paid ? nowIso() : null,
    expense.id,
    memberId,
  )

  const amount = expenseEuro(expense.split_mode, expense.total, split.value)
  const memberName = db.prepare('SELECT name FROM members WHERE id = ?').get(memberId)?.name || 'alguien'
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'expense_paid',
    entityId: expense.id,
    title: paid
      ? `marcó pagada la parte de ${memberName} (${amount.toFixed(2)} €)`
      : `desmarcó la parte de ${memberName}`,
    detail: expense.title,
  })

  const recipients = expenseRecipients(expense, req.session)
  if (paid) {
    notifyHouseholdMembers(recipients, {
      title: 'Pago registrado',
      body: `${req.session.name} marcó pagada la parte de ${memberName} (${amount.toFixed(2)} €) en «${expense.title}».`,
      url: '/gastos',
      tag: `expense-${expense.id}-paid`,
    })
  }
  broadcast(req.household.id)
  res.json({ ok: true })
})

// Saldar las cuentas entre dos personas: se marcan como pagadas todas las
// partes pendientes entre ellas (en los dos sentidos).
app.post('/api/balance/settle', auth, (req, res) => {
  const from = clean(req.body?.from, 80)
  const to = clean(req.body?.to, 80)
  if (!from || !to || from === to) return res.status(400).json({ error: 'Elige las dos personas.' })
  if (req.session.role !== 'admin' && req.session.id !== from && req.session.id !== to) {
    return res.status(403).json({ error: 'Solo las personas implicadas o un administrador pueden saldar estas cuentas.' })
  }
  const items = pairPendingSplits(req.household.id, from, to)
  if (!items.length) return res.status(409).json({ error: 'No hay nada pendiente entre estas personas.' })
  const cents = items.reduce((sum, it) => {
    const amount = Math.round(expenseEuro(it.split_mode, it.total, it.value) * 100)
    return sum + (it.member_id === from ? amount : -amount)
  }, 0)
  const paidAt = nowIso()
  const mark = db.prepare('UPDATE expense_splits SET paid = 1, paid_at = ? WHERE expense_id = ? AND member_id = ?')
  for (const it of items) mark.run(paidAt, it.expense_id, it.member_id)

  const names = new Map(householdMembers(req.household.id, { activeOnly: false }).map((m) => [m.id, m.name]))
  const amount = (Math.abs(cents) / 100).toFixed(2).replace('.', ',')
  const payer = cents >= 0 ? from : to
  const payee = cents >= 0 ? to : from
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'expense_settled',
    title: `marcó que ${names.get(payer) || 'alguien'} saldó ${amount} € con ${names.get(payee) || 'alguien'}`,
    detail: items.map((it) => it.title).filter((v, i, a) => a.indexOf(v) === i).slice(0, 3).join(', '),
  })
  const other = req.session.id === from ? to : req.session.id === to ? from : null
  const recipients = [from, to].filter((id) => id !== req.session.id)
  notifyHouseholdMembers(recipients, {
    title: 'Cuentas saldadas',
    body: `${req.session.name} marcó que ${names.get(payer)} pagó ${amount} € a ${names.get(payee)}.`,
    url: '/gastos',
    tag: `settle-${from}-${to}`,
  })
  broadcast(req.household.id)
  res.json({
    ok: true,
    amount: Math.abs(cents) / 100,
    other,
    items: items.map((it) => ({ expenseId: it.expense_id, memberId: it.member_id })),
  })
})

// Deshacer un saldo recién hecho: vuelve a dejar pendientes esas partes.
app.post('/api/balance/unsettle', auth, (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 200) : []
  const unmark = db.prepare(
    `UPDATE expense_splits SET paid = 0, paid_at = NULL
     WHERE expense_id = ? AND member_id = ?
       AND expense_id IN (SELECT id FROM expenses WHERE household_id = ? AND (paid_by IS NULL OR paid_by <> ?))`,
  )
  for (const it of items) {
    const memberId = clean(it?.memberId, 80)
    if (req.session.role !== 'admin' && memberId !== req.session.id) {
      const expense = db.prepare('SELECT paid_by FROM expenses WHERE id = ?').get(clean(it?.expenseId, 80))
      if (expense?.paid_by !== req.session.id) continue
    }
    unmark.run(clean(it?.expenseId, 80), memberId, req.household.id, memberId)
  }
  broadcast(req.household.id)
  res.json({ ok: true })
})

/* ---- gastos fijos y presupuesto ---- */

// Un gasto fijo es una plantilla: cada mes (o cada N meses), a partir de su
// día, crea un gasto normal con su reparto. Lo ya creado no cambia al editarla.
const EVERY_MONTHS = new Set([1, 2, 3, 6, 12])
const MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const monthOf = (key = dateKey()) => key.slice(0, 7)
function addMonths(period, n) {
  const [y, m] = period.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1, 12)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
function periodLabel(period) {
  const [y, m] = period.split('-').map(Number)
  const name = MONTH_NAMES[m - 1] || ''
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${y}`
}
const lastDayOf = (period) => {
  const [y, m] = period.split('-').map(Number)
  return new Date(y, m, 0).getDate()
}

function fixedSplits(row) {
  try {
    const list = JSON.parse(row.splits || '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function canSeeFixed(session, row) {
  if (session.role === 'admin' || row.visibility === 'all') return true
  return fixedSplits(row).some((s) => s.memberId === session.id)
}

function serializeFixed(row, session) {
  return {
    id: row.id,
    title: row.title,
    total: row.total,
    day: row.day,
    everyMonths: row.every_months,
    nextPeriod: row.next_period,
    splitMode: row.split_mode,
    visibility: row.visibility,
    paidBy: row.paid_by || null,
    splits: fixedSplits(row),
    canManage: session.role === 'admin' || row.created_by === session.id,
  }
}

// Partes de quien sigue en casa. Si alguien se fue, su parte se reparte
// entre los demás en proporción, para que el reparto siga cuadrando.
function activeFixedSplits(row) {
  const active = new Set(householdMembers(row.household_id).map((m) => m.id))
  const splits = fixedSplits(row).filter((s) => active.has(s.memberId))
  const target = row.split_mode === 'percent' ? 100 : Number(row.total)
  const sum = splits.reduce((acc, s) => acc + Number(s.value), 0)
  if (!splits.length || sum <= 0 || Math.abs(sum - target) <= 0.02) return splits
  const scaled = splits.map((s) => ({ memberId: s.memberId, value: Math.floor((Number(s.value) * target * 100) / sum) / 100 }))
  const rest = Math.round((target - scaled.reduce((acc, s) => acc + s.value, 0)) * 100) / 100
  scaled[0].value = Math.round((scaled[0].value + rest) * 100) / 100
  return scaled
}

function createFixedInstance(row, period) {
  const splits = activeFixedSplits(row)
  if (!splits.length) return null
  const input = {
    title: row.title,
    total: row.total,
    recurring: false,
    cycleLabel: periodLabel(period),
    splitMode: row.split_mode,
    visibility: row.visibility,
    splits,
    paidBy: row.paid_by,
  }
  const id = persistExpense(input, row.household_id, row.created_by)
  db.prepare('UPDATE expenses SET period = ?, fixed_id = ? WHERE id = ?').run(period, row.id, id)
  return id
}

function announceFixed(row, ids, period) {
  if (!ids.length) return
  logActivity({
    householdId: row.household_id,
    memberId: row.created_by,
    type: 'expense_created',
    entityId: ids[ids.length - 1],
    title: `gasto fijo de ${periodLabel(period).toLowerCase()}: «${row.title}»`,
    detail: `${Number(row.total).toFixed(2)} €`,
  })
  const recipients = expenseRecipients({ id: ids[ids.length - 1], visibility: row.visibility }, { id: null, household_id: row.household_id }, { excludeSelf: false })
  notifyHouseholdMembers(recipients, {
    title: 'Gasto fijo del mes',
    body: `«${row.title}» (${Number(row.total).toFixed(2)} €) ya está apuntado en Gastos.`,
    url: '/gastos',
    tag: `fixed-${row.id}`,
  })
  broadcast(row.household_id)
}

// Crea los gastos fijos que tocan: los de meses anteriores que falten (si el
// servidor estuvo parado) y el de este mes cuando llega su día.
function runFixedExpenses(today = dateKey()) {
  const current = monthOf(today)
  const dayNow = Number(today.slice(8, 10))
  const rows = db
    .prepare('SELECT * FROM fixed_expenses WHERE archived = 0 AND next_period <= ?')
    .all(current)
    .filter((row) => isFull(row.household_id))
  for (const row of rows) {
    let next = row.next_period
    const created = []
    let lastPeriod = next
    for (let guard = 0; next <= current && guard < 24; guard++) {
      if (next === current && dayNow < Math.min(row.day, lastDayOf(current))) break
      const id = createFixedInstance(row, next)
      if (id) created.push(id)
      lastPeriod = next
      next = addMonths(next, row.every_months)
    }
    if (next !== row.next_period) db.prepare('UPDATE fixed_expenses SET next_period = ? WHERE id = ?').run(next, row.id)
    announceFixed(row, created, lastPeriod)
  }
}

function readFixedInput(body) {
  const day = Math.min(31, Math.max(1, Math.round(Number(body.day) || 1)))
  const everyMonths = EVERY_MONTHS.has(Number(body.everyMonths)) ? Number(body.everyMonths) : 1
  return { ...readExpenseInput(body), day, everyMonths }
}

function validateFixedInput(input, session) {
  if (!input.title) return 'Ponle un concepto al gasto.'
  if (input.total <= 0) return 'El importe total debe ser mayor que cero.'
  if (input.splits.length === 0) return 'Elige al menos una persona que participe.'
  if (input.visibility === 'selected' && session.role !== 'admin') return 'Solo los administradores pueden crear gastos privados.'
  const active = new Set(householdMembers(session.household_id).map((m) => m.id))
  if (input.splits.some((s) => !active.has(s.memberId))) return 'Solo pueden participar personas que viven en casa.'
  if (input.paidBy && !active.has(input.paidBy)) return 'Quien paga debe vivir en casa.'
  return validateExpenseSplit(input)
}

app.post('/api/fixed-expenses', auth, requireFull('fixed'), (req, res) => {
  const input = readFixedInput(req.body)
  const error = validateFixedInput(input, req.session)
  if (error) return res.status(400).json({ error })
  const current = monthOf()
  const startNow = req.body.startNow !== false
  const id = uid()
  db.prepare(
    `INSERT INTO fixed_expenses (id, household_id, title, total, day, every_months, next_period, split_mode, visibility, paid_by, splits, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, req.household.id, input.title, input.total, input.day, input.everyMonths, startNow ? addMonths(current, input.everyMonths) : addMonths(current, 1),
    input.splitMode, input.visibility, input.paidBy, JSON.stringify(input.splits), req.session.id, nowIso())
  const row = db.prepare('SELECT * FROM fixed_expenses WHERE id = ?').get(id)
  if (startNow) createFixedInstance(row, current)
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'expense_created',
    entityId: id,
    title: `añadió el gasto fijo «${input.title}»`,
    detail: `${Number(input.total).toFixed(2)} € · ${input.everyMonths === 1 ? 'cada mes' : `cada ${input.everyMonths} meses`}`,
  })
  broadcast(req.household.id)
  res.status(201).json({ ok: true, id })
})

function manageableFixed(req, res) {
  const row = db
    .prepare('SELECT * FROM fixed_expenses WHERE id = ? AND household_id = ? AND archived = 0')
    .get(req.params.id, req.household.id)
  if (!row) {
    res.status(404).json({ error: 'Ese gasto fijo ya no existe.' })
    return null
  }
  if (req.session.role !== 'admin' && row.created_by !== req.session.id) {
    res.status(403).json({ error: 'Solo quien lo creó o un administrador puede cambiarlo.' })
    return null
  }
  return row
}

// Cambia los próximos meses; los gastos ya creados se quedan como están.
app.patch('/api/fixed-expenses/:id', auth, (req, res) => {
  const row = manageableFixed(req, res)
  if (!row) return
  const input = readFixedInput(req.body)
  const error = validateFixedInput(input, req.session)
  if (error) return res.status(400).json({ error })
  db.prepare(
    `UPDATE fixed_expenses SET title=?, total=?, day=?, every_months=?, split_mode=?, visibility=?, paid_by=?, splits=? WHERE id=?`,
  ).run(input.title, input.total, input.day, input.everyMonths, input.splitMode, input.visibility, input.paidBy, JSON.stringify(input.splits), row.id)
  broadcast(req.household.id)
  res.json({ ok: true })
})

app.delete('/api/fixed-expenses/:id', auth, (req, res) => {
  const row = manageableFixed(req, res)
  if (!row) return
  db.prepare('UPDATE fixed_expenses SET archived = 1 WHERE id = ?').run(row.id)
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'expense_deleted',
    entityId: row.id,
    title: `dejó de repetir el gasto fijo «${row.title}»`,
  })
  broadcast(req.household.id)
  res.json({ ok: true })
})

app.put('/api/budget', auth, adminOnly, requireFull('fixed'), (req, res) => {
  const budget = Math.round(Math.max(0, Number(req.body?.budget) || 0) * 100) / 100
  if (budget > 10_000_000) return res.status(400).json({ error: 'Ese presupuesto es demasiado alto.' })
  db.prepare('UPDATE households SET budget = ? WHERE id = ?').run(budget, req.household.id)
  broadcast(req.household.id)
  res.json({ ok: true, budget })
})

// Los gastos «que se repiten» de antes pasan a ser gastos fijos: el gasto
// actual se queda como el de este mes y la plantilla crea los siguientes.
function migrateRecurringExpenses() {
  runOnce('fixed-expenses-v1', () => {
    const current = monthOf()
    const rows = db.prepare('SELECT * FROM expenses WHERE recurring = 1 AND archived = 0').all()
    for (const exp of rows) {
      const id = uid()
      const splits = expenseSplitRows(exp.id).map((s) => ({ memberId: s.member_id, value: s.value }))
      db.prepare(
        `INSERT INTO fixed_expenses (id, household_id, title, total, day, every_months, next_period, split_mode, visibility, paid_by, splits, created_by, created_at)
         VALUES (?, ?, ?, ?, 1, 1, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, exp.household_id, exp.title, exp.total, addMonths(current, 1), exp.split_mode, exp.visibility, exp.paid_by, JSON.stringify(splits), exp.created_by, nowIso())
      db.prepare('UPDATE expenses SET recurring = 0, fixed_id = ?, period = ? WHERE id = ?').run(id, current, exp.id)
    }
  })
}

/* ---- foto del ticket ---- */

const RECEIPT_DIR = path.join(DATA_DIR, 'receipts')
const RECEIPT_TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
const RECEIPT_NAME_RE = /^[a-z0-9-]+\.(jpg|png|webp)$/

// Tipo real según los primeros bytes, no según lo que diga el navegador.
function imageExt(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg'
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp'
  return null
}

function visibleExpense(req, res) {
  const expense = db
    .prepare('SELECT * FROM expenses WHERE id = ? AND household_id = ? AND archived = 0')
    .get(req.params.id, req.household.id)
  if (!expense || !canSeeExpense(req.session, expense)) {
    res.status(404).json({ error: 'Ese gasto ya no existe.' })
    return null
  }
  return expense
}

function removeReceiptFile(name) {
  if (name && RECEIPT_NAME_RE.test(name)) fs.rmSync(path.join(RECEIPT_DIR, name), { force: true })
}

app.put('/api/expenses/:id/receipt', auth, requireFull('receipts'), express.raw({ type: 'image/*', limit: '4mb' }), (req, res) => {
  const expense = visibleExpense(req, res)
  if (!expense) return
  const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
  const ext = imageExt(buf)
  if (!ext) return res.status(400).json({ error: 'Sube una foto (JPG, PNG o WebP).' })
  fs.mkdirSync(RECEIPT_DIR, { recursive: true })
  const name = `${expense.id.toLowerCase().replace(/[^a-z0-9]/g, '')}-${crypto.randomBytes(4).toString('hex')}.${ext}`
  fs.writeFileSync(path.join(RECEIPT_DIR, name), buf)
  db.prepare('UPDATE expenses SET receipt = ? WHERE id = ?').run(name, expense.id)
  removeReceiptFile(expense.receipt)
  void sendOffsite(`receipts/${name}`, buf, RECEIPT_TYPES[ext])
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'expense_updated',
    entityId: expense.id,
    title: `añadió el ticket de «${expense.title}»`,
  })
  broadcast(req.household.id)
  res.json({ ok: true })
})

app.get('/api/expenses/:id/receipt', auth, (req, res) => {
  const expense = visibleExpense(req, res)
  if (!expense) return
  const name = expense.receipt
  const file = name && RECEIPT_NAME_RE.test(name) ? path.join(RECEIPT_DIR, name) : null
  if (!file || !fs.existsSync(file)) return res.status(404).json({ error: 'Este gasto no tiene ticket.' })
  res.set('Cache-Control', 'private, max-age=86400')
  res.type(RECEIPT_TYPES[name.split('.').pop()]).sendFile(file)
})

app.delete('/api/expenses/:id/receipt', auth, (req, res) => {
  const expense = visibleExpense(req, res)
  if (!expense) return
  removeReceiptFile(expense.receipt)
  db.prepare('UPDATE expenses SET receipt = NULL WHERE id = ?').run(expense.id)
  broadcast(req.household.id)
  res.json({ ok: true })
})

/* ---------------- familia ---------------- */

app.get('/api/members', auth, (req, res) => {
  res.json({
    members: householdMembers(req.household.id),
    formerMembers: householdMembers(req.household.id, { activeOnly: false }).filter((m) => !m.active),
    code: req.household.code,
  })
})

app.post('/api/members', auth, adminOnly, (req, res) => {
  const name = clean(req.body.name, 40)
  // Si el admin no elige un PIN inicial, se genera uno. La persona tendrá que
  // cambiarlo al entrar por primera vez.
  const pin = req.body.pin === undefined || req.body.pin === '' ? randomPin() : req.body.pin
  const role = req.body.role === 'admin' ? 'admin' : 'member'
  const color = COLOR_RE.test(req.body.color || '') ? req.body.color : '#2563EB'
  const avatar = clean(req.body.avatar, 16)
  if (!name) return res.status(400).json({ error: 'Escribe el nombre de la persona.' })
  if (!validPin(pin)) return res.status(400).json({ error: PIN_ERROR })
  if (!isFull(req.household.id) && householdMembers(req.household.id).length >= planSettings().freeMemberLimit) {
    return res.status(402).json(upgradeError('members'))
  }
  const duplicate = db
    .prepare('SELECT 1 FROM members WHERE household_id = ? AND active = 1 AND lower(name) = lower(?)')
    .get(req.household.id, name)
  if (duplicate) return res.status(409).json({ error: 'Ya hay alguien con ese nombre en casa.' })

  const memberId = addMemberRow({ householdId: req.household.id, name, role, pin, color, avatar, mustChangePin: true })
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'member_joined',
    entityId: memberId,
    title: `añadió a ${name} a la familia`,
  })
  broadcast(req.household.id)
  res.status(201).json({ ok: true, id: memberId, pin, name, code: req.household.code })
})

// El admin restablece el PIN de alguien: se genera uno nuevo, se cierran sus
// sesiones y al entrar tendrá que crear el suyo.
app.post('/api/members/:id/reset-pin', auth, adminOnly, (req, res) => {
  const target = db
    .prepare('SELECT * FROM members WHERE id = ? AND household_id = ? AND active = 1')
    .get(req.params.id, req.household.id)
  if (!target) return res.status(404).json({ error: 'Esa persona no está en tu hogar.' })
  if (target.id === req.session.id) return res.status(400).json({ error: 'Para tu propio PIN usa «Cambiar PIN».' })
  const pin = randomPin()
  const { hash, salt } = hashPin(pin)
  db.prepare('UPDATE members SET pin_hash = ?, pin_salt = ?, must_change_pin = 1 WHERE id = ?').run(hash, salt, target.id)
  db.prepare('DELETE FROM sessions WHERE member_id = ?').run(target.id)
  loginFails.delete(target.id)
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'member_updated',
    entityId: target.id,
    title: `restableció el PIN de ${target.name}`,
  })
  broadcast(req.household.id)
  res.json({ ok: true, pin, name: target.name, code: req.household.code })
})

app.patch('/api/members/:id', auth, (req, res) => {
  const target = db
    .prepare('SELECT * FROM members WHERE id = ? AND household_id = ?')
    .get(req.params.id, req.household.id)
  if (!target) return res.status(404).json({ error: 'Esa persona no está en tu hogar.' })
  const isSelf = target.id === req.session.id
  if (req.session.role !== 'admin' && !isSelf) {
    return res.status(403).json({ error: 'Solo puedes editar tu propio perfil.' })
  }

  const fields = []
  const values = []
  const name = clean(req.body.name, 40)
  if (name) {
    fields.push('name = ?')
    values.push(name)
  }
  if (COLOR_RE.test(req.body.color || '')) {
    fields.push('color = ?')
    values.push(req.body.color)
  }
  if (typeof req.body.avatar === 'string') {
    fields.push('avatar = ?')
    values.push(clean(req.body.avatar, 16))
  }
  if (typeof req.body.pushEnabled === 'boolean') {
    fields.push('push_enabled = ?')
    values.push(req.body.pushEnabled ? 1 : 0)
  }
  if (req.session.role === 'admin' && (req.body.role === 'admin' || req.body.role === 'member')) {
    if (target.role === 'admin' && req.body.role === 'member') {
      const admins = db
        .prepare("SELECT COUNT(*) AS n FROM members WHERE household_id = ? AND role = 'admin' AND active = 1")
        .get(req.household.id).n
      if (admins <= 1) return res.status(400).json({ error: 'El hogar necesita al menos un administrador.' })
    }
    fields.push('role = ?')
    values.push(req.body.role)
  }
  if (req.body.pin !== undefined && req.body.pin !== '') {
    if (!validPin(req.body.pin)) return res.status(400).json({ error: PIN_ERROR })
    if (!isSelf) {
      const { hash, salt } = hashPin(req.body.pin)
      fields.push('pin_hash = ?', 'pin_salt = ?', 'must_change_pin = 1')
      values.push(hash, salt)
      db.prepare('DELETE FROM sessions WHERE member_id = ?').run(target.id)
    } else {
      const check = verifyPin(String(req.body.currentPin || ''), target.pin_salt, target.pin_hash)
      if (!check) return res.status(403).json({ error: 'El PIN actual no es correcto.' })
      const { hash, salt } = hashPin(req.body.pin)
      fields.push('pin_hash = ?', 'pin_salt = ?', 'must_change_pin = 0')
      values.push(hash, salt)
    }
  }
  if (!fields.length) return res.status(400).json({ error: 'No hay cambios que guardar.' })

  values.push(target.id)
  db.prepare(`UPDATE members SET ${fields.join(', ')} WHERE id = ?`).run(...values)
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'member_updated',
    entityId: target.id,
    title: isSelf ? 'actualizó su perfil' : `actualizó el perfil de ${target.name}`,
  })
  broadcast(req.household.id)
  res.json({ ok: true })
})

app.delete('/api/members/:id', auth, adminOnly, (req, res) => {
  const target = db
    .prepare('SELECT * FROM members WHERE id = ? AND household_id = ?')
    .get(req.params.id, req.household.id)
  if (!target) return res.status(404).json({ error: 'Esa persona no está en tu hogar.' })
  if (target.id === req.session.id) return res.status(400).json({ error: 'No puedes quitarte a ti mismo.' })
  if (target.role === 'admin') {
    const admins = db
      .prepare("SELECT COUNT(*) AS n FROM members WHERE household_id = ? AND role = 'admin' AND active = 1")
      .get(req.household.id).n
    if (admins <= 1) return res.status(400).json({ error: 'El hogar necesita al menos un administrador.' })
  }
  db.prepare('UPDATE members SET active = 0 WHERE id = ?').run(target.id)
  // Sus tareas asignadas vuelven a ser de toda la casa. Sus partes en gastos
  // se conservan para que los repartos sigan cuadrando.
  db.prepare('UPDATE tasks SET assigned_to = NULL WHERE assigned_to = ? AND household_id = ?').run(target.id, req.household.id)
  db.prepare('DELETE FROM task_members WHERE member_id = ?').run(target.id)
  db.prepare('DELETE FROM push_subscriptions WHERE member_id = ?').run(target.id)
  db.prepare('DELETE FROM sessions WHERE member_id = ?').run(target.id)
  logActivity({
    householdId: req.household.id,
    memberId: req.session.id,
    type: 'member_left',
    entityId: target.id,
    title: `quitó a ${target.name} del hogar`,
  })
  broadcast(req.household.id)
  res.json({ ok: true })
})

/* ---------------- agenda familiar ---------------- */

function parseIds(value) {
  try {
    const list = JSON.parse(value || '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function serializeEvent(row, session) {
  return {
    id: row.id,
    title: row.title,
    date: row.date,
    time: row.time,
    repeat: row.repeat,
    memberIds: parseIds(row.member_ids),
    notes: row.notes,
    createdBy: row.created_by,
    canManage: session.role === 'admin' || row.created_by === session.id,
  }
}

function readEventInput(body, householdId, existing = null) {
  const title = clean(body.title, 120) || existing?.title || ''
  const date = validDate(body.date) ? body.date : existing?.date || ''
  const time = body.time === undefined ? existing?.time || '' : TIME_RE.test(String(body.time || '')) ? body.time : ''
  const repeat = REPEATS.has(body.repeat) ? body.repeat : existing?.repeat || 'none'
  const activeIds = new Set(householdMembers(householdId).map((m) => m.id))
  const memberIds = Array.isArray(body.memberIds)
    ? [...new Set(body.memberIds.map(String))].filter((id) => activeIds.has(id))
    : parseIds(existing?.member_ids)
  const notes = body.notes === undefined ? existing?.notes || '' : cleanMultiline(body.notes, 400)
  return { title, date, time, repeat, memberIds, notes }
}

function eventWhen(input) {
  const [y, m, d] = input.date.split('-').map(Number)
  const day = new Date(y, m - 1, d, 12).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })
  return `${day}${input.time ? `, ${input.time}` : ''}`
}

app.post('/api/events', auth, (req, res) => {
  const input = readEventInput(req.body || {}, req.household.id)
  if (!input.title) return res.status(400).json({ error: 'Ponle un nombre al evento.' })
  if (!input.date) return res.status(400).json({ error: 'Elige el día del evento.' })
  const id = clientId(req.body?.id) || uid()
  if (db.prepare('SELECT 1 FROM events WHERE id = ?').get(id)) return res.json({ ok: true, id })
  db.prepare(
    `INSERT INTO events (id, household_id, title, date, time, repeat, member_ids, notes, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, req.household.id, input.title, input.date, input.time, input.repeat, JSON.stringify(input.memberIds), input.notes, req.session.id, nowIso())
  logActivity({ householdId: req.household.id, memberId: req.session.id, type: 'event_created', entityId: id, title: `añadió «${input.title}» a la agenda`, detail: eventWhen(input) })
  const recipients = (input.memberIds.length ? input.memberIds : householdMembers(req.household.id).map((m) => m.id)).filter((mid) => mid !== req.session.id)
  notifyHouseholdMembers(recipients, { title: 'Nuevo en la agenda', body: `${input.title} · ${eventWhen(input)}`, url: '/agenda', tag: `event-${id}` })
  broadcast(req.household.id)
  res.status(201).json({ ok: true, id })
})

app.patch('/api/events/:id', auth, (req, res) => {
  const row = db.prepare('SELECT * FROM events WHERE id = ? AND household_id = ?').get(req.params.id, req.household.id)
  if (!row) return res.status(404).json({ error: 'Ese evento ya no existe.' })
  if (req.session.role !== 'admin' && row.created_by !== req.session.id) return res.status(403).json({ error: 'Solo quien lo creó o un administrador puede cambiarlo.' })
  const input = readEventInput(req.body || {}, req.household.id, row)
  if (!input.title || !input.date) return res.status(400).json({ error: 'El evento necesita nombre y día.' })
  db.prepare('UPDATE events SET title=?, date=?, time=?, repeat=?, member_ids=?, notes=? WHERE id=?').run(
    input.title, input.date, input.time, input.repeat, JSON.stringify(input.memberIds), input.notes, row.id,
  )
  broadcast(req.household.id)
  res.json({ ok: true })
})

app.delete('/api/events/:id', auth, (req, res) => {
  const row = db.prepare('SELECT * FROM events WHERE id = ? AND household_id = ?').get(req.params.id, req.household.id)
  if (!row) return res.status(404).json({ error: 'Ese evento ya no existe.' })
  if (req.session.role !== 'admin' && row.created_by !== req.session.id) return res.status(403).json({ error: 'Solo quien lo creó o un administrador puede borrarlo.' })
  db.prepare('DELETE FROM events WHERE id = ?').run(row.id)
  logActivity({ householdId: req.household.id, memberId: req.session.id, type: 'event_deleted', title: `quitó «${row.title}» de la agenda` })
  broadcast(req.household.id)
  res.json({ ok: true })
})

/* ---------------- menú semanal ---------------- */

const MEAL_SLOTS = new Set(['comida', 'cena'])
const serializeMeal = (row) => ({ id: row.id, date: row.date, slot: row.slot, title: row.title, ingredients: parseIds(row.ingredients) })

// Guarda el plato de un día y comida; sin nombre, lo quita.
app.put('/api/meals', auth, requireFull('menu'), (req, res) => {
  const date = validDate(req.body?.date) ? req.body.date : ''
  const slot = MEAL_SLOTS.has(req.body?.slot) ? req.body.slot : ''
  if (!date || !slot) return res.status(400).json({ error: 'Falta el día o la comida.' })
  const title = clean(req.body?.title, 120)
  if (!title) {
    db.prepare('DELETE FROM meals WHERE household_id = ? AND date = ? AND slot = ?').run(req.household.id, date, slot)
    broadcast(req.household.id)
    return res.json({ ok: true, removed: true })
  }
  const ingredients = Array.isArray(req.body?.ingredients)
    ? [...new Set(req.body.ingredients.map((i) => clean(i, 90)).filter(Boolean))].slice(0, 40)
    : []
  db.prepare(
    `INSERT INTO meals (id, household_id, date, slot, title, ingredients, created_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (household_id, date, slot) DO UPDATE SET title = excluded.title, ingredients = excluded.ingredients, updated_at = excluded.updated_at`,
  ).run(uid(), req.household.id, date, slot, title, JSON.stringify(ingredients), req.session.id, nowIso())
  broadcast(req.household.id)
  res.json({ ok: true })
})

// Pasa los ingredientes de uno o varios platos a la lista de la compra.
app.post('/api/meals/to-shopping', auth, requireFull('menu'), (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).slice(0, 60) : []
  const rows = ids.length
    ? db.prepare(`SELECT * FROM meals WHERE household_id = ? AND id IN (${ids.map(() => '?').join(',')})`).all(req.household.id, ...ids)
    : []
  const shopSlugs = categorySlugs(req.household.id, 'shop')
  const pending = pendingNameKeys(req.household.id)
  let count = 0
  let skipped = 0
  const added = []
  for (const row of rows) {
    for (const raw of parseIds(row.ingredients)) {
      const item = readShopItem(parseItemText(raw), req.household.id, shopSlugs)
      if (!item.name || pending.has(nameKey(item.name))) {
        skipped += 1
        continue
      }
      pending.add(nameKey(item.name))
      insertShopItem(req.household.id, req.session.id, item, { note: `Para: ${row.title}`.slice(0, 160) })
      added.push(item.name)
      count += 1
    }
  }
  if (count) {
    logActivity({
      householdId: req.household.id,
      memberId: req.session.id,
      type: 'item_added',
      title: `añadió ${count} ingrediente${count === 1 ? '' : 's'} del menú a la compra`,
      detail: added.slice(0, 3).join(', ') + (added.length > 3 ? '…' : ''),
    })
    broadcast(req.household.id)
  }
  res.json({ ok: true, count, skipped })
})

/* ---------------- recordatorios ---------------- */

// Lo que necesita un recordatorio: las tareas que esa persona puede ver y las
// compras urgentes de su casa.
function reminderContext(member) {
  const tasks = db
    .prepare('SELECT * FROM tasks WHERE household_id = ? AND archived = 0')
    .all(member.household_id)
    .filter((task) => canSeeTask(member, task))
    .map((task) => serializeTask(task, member))
  const urgentShopping = db
    .prepare("SELECT COUNT(*) AS n FROM shopping_items WHERE household_id = ? AND status = 'pending' AND priority = 1")
    .get(member.household_id).n
  const today = dateKey()
  const events = db
    .prepare('SELECT * FROM events WHERE household_id = ?')
    .all(member.household_id)
    .filter((e) => occursOn(e, today))
    .filter((e) => {
      const ids = parseIds(e.member_ids)
      return !ids.length || ids.includes(member.id)
    })
    .sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))
    .map((e) => ({ title: e.title, time: e.time }))
  return { tasks, urgentShopping, events }
}

app.get('/api/reminders/preview', auth, (req, res) => {
  const ctx = reminderContext(req.session)
  res.json({
    morning: buildReminder('morning', req.session, ctx.tasks, ctx),
    evening: buildReminder('evening', req.session, ctx.tasks, ctx),
  })
})

// Envía ahora el recordatorio de la mañana para ver cómo llega.
app.post('/api/reminders/test', auth, async (req, res) => {
  const { sendToMembers } = await import('./push.js')
  const ctx = reminderContext(req.session)
  const message = buildReminder('morning', req.session, ctx.tasks, ctx) || {
    title: `Buenos días, ${req.session.name} ☀️`,
    body: 'Hoy no tienes nada pendiente. Así llegará tu recordatorio cada mañana.',
    url: '/inicio',
    tag: 'reminder-test',
  }
  const result = await sendToMembers([req.session.id], message)
  if (!result.sent) {
    return res.status(409).json({ error: 'Este dispositivo no tiene los avisos activados. Actívalos primero.' })
  }
  res.json({ ok: true })
})

/* ---------------- push ---------------- */

app.get('/api/push/key', auth, (_req, res) => {
  res.json({ publicKey: vapidPublicKey })
})

app.post('/api/push/subscribe', auth, (req, res) => {
  const sub = req.body?.subscription
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
    return res.status(400).json({ error: 'Suscripción push no válida.' })
  }
  db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(sub.endpoint)
  db.prepare(
    'INSERT INTO push_subscriptions (id, member_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(uid(), req.session.id, sub.endpoint, sub.keys.p256dh, sub.keys.auth, nowIso())
  db.prepare('UPDATE members SET push_enabled = 1 WHERE id = ?').run(req.session.id)
  broadcast(req.household.id)
  res.status(201).json({ ok: true })
})

app.post('/api/push/unsubscribe', auth, (req, res) => {
  const endpoint = clean(req.body?.endpoint, 500)
  if (endpoint) db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND member_id = ?').run(endpoint, req.session.id)
  broadcast(req.household.id)
  res.json({ ok: true })
})

app.post('/api/push/test', auth, async (req, res) => {
  const { sendToMembers } = await import('./push.js')
  const result = await sendToMembers([req.session.id], {
    title: 'NoteHome · avisos activos',
    body: 'Todo listo: te avisaremos cuando haya tareas o compras nuevas.',
    url: '/inicio',
    tag: 'test',
  })
  if (!result.sent) {
    return res.status(409).json({
      error: 'No hay ninguna suscripción activa en este dispositivo. Activa los avisos primero.',
    })
  }
  res.json({ ok: true, sent: result.sent })
})

/* ---------------- superadmin ---------------- */

registerAdminRoutes(app)
registerPlanRoutes(app, { auth, adminOnly, adminAuth, broadcast, baseUrl })
registerSiteRoutes(app, { adminAuth })
registerPriceRoutes(app, { auth, adminAuth, broadcast, clean })

/* ---------------- frontend (panel táctil) ---------------- */

const PANEL = path.join(__dirname, '..', 'index.html')
const ADMIN = path.join(__dirname, '..', 'admin.html')
const PUBLIC_DIR = path.join(__dirname, '..', 'public')

if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR, { index: false }))
}

app.get('/admin', (_req, res) => {
  res.set('X-Robots-Tag', 'noindex, nofollow')
  if (fs.existsSync(ADMIN)) return res.sendFile(ADMIN)
  res.status(404).send('Panel de superadmin no encontrado.')
})

// Pantallas del panel (la app); el resto de rutas desconocidas dan 404.
const APP_PAGES = new Set(['/inicio', '/compras', '/tareas', '/gastos', '/agenda', '/actividad', '/index.html'])
app.use((req, res, next) => {
  if (req.method !== 'GET' || !APP_PAGES.has(req.path.replace(/\/+$/, ''))) return next()
  res.set('X-Robots-Tag', 'noindex')
  if (fs.existsSync(PANEL)) return res.sendFile(PANEL)
  next()
})

app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Ruta no encontrada.' })
  res.status(404).type('html').send('<!DOCTYPE html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Página no encontrada</title><link rel="stylesheet" href="/site.css"><main class="page"><h1>Esta página no existe</h1><p><a href="/">Ir al inicio</a> o <a href="/inicio">abrir mi panel</a>.</p></main></html>')
})

app.use((error, _req, res, _next) => {
  console.error('[notehome]', error)
  res.status(500).json({ error: 'Algo salió mal. Inténtalo de nuevo.' })
})

runShoppingMigrations({
  defaultCategories: DEFAULT_CATEGORIES,
  uid,
  onBeforeMigrating: () => console.log(`[notehome] copia antes de migrar: ${createBackup('antes-de-migrar')}`),
})
migrateRecurringExpenses()
runPlanMigrations()
runSiteMigrations()
scheduleDailyBackups()
schedulePriceImports()
// Para el recordatorio con hora de una tarea: la tarea vista por la casa y
// las personas activas que pueden verla.
function taskReminderContext(row) {
  const members = householdMembers(row.household_id).filter((m) => canSeeTask(m, row))
  return { task: serializeTask(row, members[0] || {}), memberIds: members.map((m) => m.id) }
}

startReminders(reminderContext, taskReminderContext)
// Gastos fijos: al arrancar y cada hora.
const fixedTick = () => {
  try {
    runFixedExpenses()
  } catch (error) {
    console.error('[notehome] error al crear gastos fijos', error)
  }
}
fixedTick()
setInterval(fixedTick, 3600_000).unref()

app.listen(PORT, HOST, () => {
  console.log(`\n🏠  Panel Hogar en http://localhost:${PORT}`)
  console.log(`    Panel superadmin en http://localhost:${PORT}/admin`)
  if (!process.env.SUPERADMIN_PASSWORD) {
    console.warn('    ⚠️  SUPERADMIN_PASSWORD sin configurar: usando credenciales por defecto (admin / admin). Cámbialas en producción.')
  }
  if (process.env.NODE_ENV === 'production' && superAdminCredentials.password === 'admin') {
    console.warn('    ⚠️  Panel superadmin desactivado: la contraseña es «admin». Define SUPERADMIN_PASSWORD.')
  }
  console.log(`    Zona horaria: ${Intl.DateTimeFormat().resolvedOptions().timeZone} (cámbiala con TZ)`)
})
