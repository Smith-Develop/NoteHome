import crypto from 'node:crypto'
import express from 'express'
import { db, uid, nowIso } from './db.js'
import { getSetting, saveSetting } from './settings.js'
import { runOnce } from './shopping.js'

// Planes por hogar: «free» (Gratis) y «full» (Completo, pago único).
// Los límites se comprueban aquí, en el servidor; la app solo los muestra.

export const PLAN_FEATURES = {
  members: 'Más de 4 personas en casa',
  fixed: 'Gastos fijos automáticos y presupuesto mensual',
  receipts: 'Fotos de tickets en los gastos',
  menu: 'Menú semanal con paso a la lista de la compra',
  rotation: 'Turnos rotativos de tareas',
  export: 'Exportar los gastos a Excel',
}
export const FREE_FEATURES = [
  'Lista de la compra compartida, con categorías y envío por WhatsApp',
  'Tareas de casa con recordatorios',
  'Gastos compartidos y balance de quién debe a quién',
  'Agenda familiar',
  'Uso sin conexión',
  'Hasta 4 personas',
]

const PLAN_DEFAULTS = { priceCents: 1499, currency: 'eur', freeMemberLimit: 4, launchNote: '' }
export const planSettings = () => getSetting('plans', PLAN_DEFAULTS)

for (const sql of [
  "ALTER TABLE households ADD COLUMN plan TEXT NOT NULL DEFAULT 'free'",
  'ALTER TABLE households ADD COLUMN plan_since TEXT',
  'ALTER TABLE households ADD COLUMN plan_source TEXT',
]) {
  try {
    db.exec(sql)
  } catch {
    /* la columna ya existe */
  }
}
db.exec(`CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_ref TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'eur',
  email TEXT,
  created_at TEXT NOT NULL
)`)

// Las casas que ya existían antes de los planes se quedan con todo (fundadoras).
export function runPlanMigrations() {
  runOnce('plans-v1', () => {
    db.prepare("UPDATE households SET plan = 'full', plan_source = 'fundador', plan_since = ? WHERE plan = 'free'").run(nowIso())
  })
}

export function householdPlan(householdId) {
  const row = db.prepare('SELECT plan, plan_since, plan_source FROM households WHERE id = ?').get(householdId)
  return { plan: row?.plan === 'full' ? 'full' : 'free', since: row?.plan_since || null, source: row?.plan_source || null }
}
export const isFull = (householdId) => householdPlan(householdId).plan === 'full'

export function upgradeError(feature) {
  return { error: `${PLAN_FEATURES[feature]}: disponible en el plan Completo.`, upgrade: true, feature }
}

// Middleware: corta la petición si la casa está en el plan Gratis.
export const requireFull = (feature) => (req, res, next) =>
  isFull(req.household.id) ? next() : res.status(402).json(upgradeError(feature))

export function setPlan(householdId, plan, source) {
  db.prepare('UPDATE households SET plan = ?, plan_source = ?, plan_since = ? WHERE id = ?').run(
    plan === 'full' ? 'full' : 'free',
    source,
    nowIso(),
    householdId,
  )
}

// Pago registrado: activa el plan. Repetir el mismo pago no hace nada.
export function recordPayment({ householdId, provider, ref, amountCents, currency, email }) {
  if (db.prepare('SELECT 1 FROM payments WHERE provider_ref = ?').get(ref)) return false
  if (!db.prepare('SELECT 1 FROM households WHERE id = ?').get(householdId)) return false
  db.prepare(
    'INSERT INTO payments (id, household_id, provider, provider_ref, amount_cents, currency, email, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(uid(), householdId, provider, ref, Math.round(Number(amountCents) || 0), String(currency || 'eur').toLowerCase(), email || null, nowIso())
  setPlan(householdId, 'full', provider)
  return true
}

/* ---------------- Stripe (pago único con Checkout) ---------------- */

export const stripeEnabled = () => Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET)

function formEncode(obj, prefix = '') {
  const out = []
  for (const [key, value] of Object.entries(obj)) {
    const name = prefix ? `${prefix}[${key}]` : key
    if (value && typeof value === 'object') out.push(formEncode(value, name))
    else if (value !== undefined && value !== null) out.push(`${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
  }
  return out.filter(Boolean).join('&')
}

async function createCheckout({ householdId, householdName, baseUrl }) {
  const plan = planSettings()
  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + process.env.STRIPE_SECRET_KEY,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: formEncode({
      mode: 'payment',
      client_reference_id: householdId,
      success_url: `${baseUrl}/inicio?pago=ok`,
      cancel_url: `${baseUrl}/inicio?pago=cancelado`,
      locale: 'es',
      line_items: {
        0: {
          quantity: 1,
          price_data: {
            currency: plan.currency,
            unit_amount: plan.priceCents,
            product_data: { name: 'Panel Hogar · Plan Completo', description: `Pago único para el hogar «${householdName}»` },
          },
        },
      },
      metadata: { household_id: householdId },
    }),
    signal: AbortSignal.timeout(20_000),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data?.url) throw new Error(data?.error?.message || 'Stripe no respondió.')
  return data.url
}

// Firma de los avisos de Stripe: «t=…,v1=…», HMAC-SHA256 de «t.cuerpo».
export function verifyStripeSignature(payload, header, secret, toleranceSec = 300, now = Date.now()) {
  const parts = Object.fromEntries(
    String(header || '')
      .split(',')
      .map((kv) => kv.split('='))
      .filter((kv) => kv.length === 2),
  )
  const t = Number(parts.t)
  const signatures = String(header || '')
    .split(',')
    .filter((kv) => kv.startsWith('v1='))
    .map((kv) => kv.slice(3))
  if (!t || !signatures.length) return false
  if (Math.abs(now / 1000 - t) > toleranceSec) return false
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex')
  return signatures.some((sig) => sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)))
}

export const publicPlans = () => {
  const s = planSettings()
  return {
    free: { features: FREE_FEATURES.map((f) => f.replace('Hasta 4 personas', `Hasta ${s.freeMemberLimit} personas`)), memberLimit: s.freeMemberLimit },
    full: { priceCents: s.priceCents, currency: s.currency, features: Object.values(PLAN_FEATURES), launchNote: s.launchNote },
    checkout: stripeEnabled(),
    contactEmail: getSetting('site').contactEmail || '',
  }
}

export function registerPlanRoutes(app, { auth, adminOnly, adminAuth, broadcast, baseUrl }) {
  app.get('/api/plans', (_req, res) => res.json(publicPlans()))

  app.post('/api/billing/checkout', auth, adminOnly, async (req, res) => {
    if (isFull(req.household.id)) return res.status(409).json({ error: 'Tu casa ya tiene el plan Completo.' })
    if (!stripeEnabled()) return res.status(503).json({ error: 'El pago en línea aún no está activo. Escríbenos y te lo activamos.' })
    try {
      res.json({ url: await createCheckout({ householdId: req.household.id, householdName: req.household.name, baseUrl: baseUrl(req) }) })
    } catch (error) {
      console.error('[pagos] no se pudo crear el pago', error.message)
      res.status(502).json({ error: 'No se pudo abrir el pago. Inténtalo de nuevo en un rato.' })
    }
  })

  // Stripe avisa aquí cuando se completa un pago. El cuerpo llega sin
  // procesar (ver index.js) para poder comprobar la firma.
  app.post('/api/billing/webhook', express.raw({ type: '*/*', limit: '256kb' }), (req, res) => {
    const secret = process.env.STRIPE_WEBHOOK_SECRET
    const payload = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : ''
    if (!secret || !verifyStripeSignature(payload, req.get('stripe-signature'), secret)) {
      return res.status(400).json({ error: 'Firma no válida.' })
    }
    let event
    try {
      event = JSON.parse(payload)
    } catch {
      return res.status(400).json({ error: 'Aviso no válido.' })
    }
    const session = event?.data?.object
    if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event?.type) && session?.payment_status === 'paid') {
      const householdId = session.client_reference_id || session.metadata?.household_id
      const done = recordPayment({
        householdId,
        provider: 'stripe',
        ref: session.id,
        amountCents: session.amount_total,
        currency: session.currency,
        email: session.customer_details?.email,
      })
      if (done) {
        console.log(`[pagos] plan Completo activado para ${householdId}`)
        broadcast(householdId)
      }
    }
    res.json({ received: true })
  })

  /* ---- superadmin ---- */

  app.get('/api/admin/plans', adminAuth, (_req, res) => {
    const counts = db.prepare("SELECT plan, plan_source AS source, COUNT(*) AS n FROM households GROUP BY plan, plan_source").all()
    const revenue = db.prepare('SELECT currency, SUM(amount_cents) AS cents, COUNT(*) AS n FROM payments GROUP BY currency').all()
    const payments = db
      .prepare(
        `SELECT p.*, h.name AS household_name, h.code AS household_code FROM payments p
         LEFT JOIN households h ON h.id = p.household_id ORDER BY p.created_at DESC LIMIT 100`,
      )
      .all()
      .map((p) => ({ id: p.id, household: p.household_name || '(borrada)', code: p.household_code, provider: p.provider, amountCents: p.amount_cents, currency: p.currency, email: p.email, createdAt: p.created_at }))
    res.json({ settings: planSettings(), stripe: stripeEnabled(), counts, revenue, payments })
  })

  app.put('/api/admin/plans', adminAuth, (req, res) => {
    const priceCents = Math.round(Number(req.body?.priceCents))
    const freeMemberLimit = Math.round(Number(req.body?.freeMemberLimit))
    const currency = String(req.body?.currency || 'eur').toLowerCase()
    if (!(priceCents >= 50 && priceCents <= 100_000)) return res.status(400).json({ error: 'El precio debe estar entre 0,50 y 1.000.' })
    if (!(freeMemberLimit >= 1 && freeMemberLimit <= 50)) return res.status(400).json({ error: 'El límite de personas debe estar entre 1 y 50.' })
    if (!['eur', 'usd', 'gbp', 'mxn', 'cop', 'ars', 'clp'].includes(currency)) return res.status(400).json({ error: 'Moneda no admitida.' })
    saveSetting('plans', { priceCents, currency, freeMemberLimit, launchNote: String(req.body?.launchNote || '').trim().slice(0, 140) })
    res.json({ ok: true })
  })

  app.post('/api/admin/households/:id/plan', adminAuth, (req, res) => {
    if (!db.prepare('SELECT 1 FROM households WHERE id = ?').get(req.params.id)) return res.status(404).json({ error: 'Hogar no encontrado.' })
    const plan = req.body?.plan === 'full' ? 'full' : 'free'
    setPlan(req.params.id, plan, 'manual')
    broadcast(req.params.id)
    res.json({ ok: true, plan })
  })
}
