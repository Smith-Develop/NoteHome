/* NoteHome · lógica de la app (antes dentro de index.html).
   Script clásico, no módulo: el HTML llama a estas funciones desde onclick. */
// =========================================================
// 1. UTILIDADES
// =========================================================
const $ = (s) => document.querySelector(s)
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
// Iconos de línea de la interfaz (una sola familia, sin emojis).
const ICONS = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  cart: '<path d="M3 4h2l2.2 11h11l2-8H6.2"/><circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/>',
  bag: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  tasks: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  utensils: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10"/><path d="M17 3c-2 1-3 4-3 7h3v11"/>',
  euro: '<path d="M17 6a7 7 0 1 0 0 12"/><path d="M4 10h9M4 14h9"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16v.5"/>',
  chev: '<path d="M9 5l7 7-7 7"/>',
  more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>',
  store: '<path d="M4 10v10h16V10"/><path d="M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
}
const ic = (name, size = 20) => `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`

// Importes en formato español: 1.234,50 €
const money = (n) => (Number(n) || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
// ---- tema: claro (por defecto), oscuro o automático según el móvil ----
const THEME_KEY = 'notehome.theme'
const lightQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null
function themeChoice() { try { return localStorage.getItem(THEME_KEY) || 'light' } catch { return 'light' } }
function applyTheme() {
  const choice = themeChoice()
  const light = choice === 'light' || (choice === 'auto' && Boolean(lightQuery?.matches))
  document.documentElement.classList.toggle('theme-light', light)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#ffffff' : '#141414')
}
function setTheme(choice) {
  try { localStorage.setItem(THEME_KEY, choice) } catch { /* sin almacenamiento */ }
  applyTheme()
}
lightQuery?.addEventListener?.('change', applyTheme)
applyTheme()

const money0 = (n) => Math.round(Number(n) || 0).toLocaleString('es-ES') + ' €'

function initials(name) {
  const p = String(name || '?').trim().split(/\s+/).filter(Boolean)
  if (!p.length) return '?'
  if (p.length === 1) return p[0].slice(0, 2).toUpperCase()
  return (p[0][0] + p[p.length - 1][0]).toUpperCase()
}
function readableText(hex) {
  const c = (hex || '#2563EB').replace('#', '')
  const full = c.length === 3 ? c.split('').map((x) => x + x).join('') : c
  const r = parseInt(full.slice(0, 2), 16), g = parseInt(full.slice(2, 4), 16), b = parseInt(full.slice(4, 6), 16)
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return lum > 160 ? '#0f172a' : '#ffffff'
}
function avatar(m, size) {
  const s = size || 34
  const color = (m && m.color) || '#2563EB'
  const emoji = m && m.avatar ? String(m.avatar) : ''
  const fg = readableText(color)
  return `<span class="avatar" style="width:${s}px;height:${s}px;font-size:${Math.round(s * (emoji ? 0.52 : 0.36))}px;background:${esc(color)};color:${fg}">${emoji ? esc(emoji) : esc(initials(m && m.name))}</span>`
}
function relTime(iso) {
  if (!iso) return ''
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return 'ahora mismo'
  if (mins < 60) return `hace ${mins} min`
  const h = Math.round(mins / 60)
  if (h < 24) return `hace ${h} h`
  const d = Math.round(h / 24)
  if (d === 1) return 'ayer'
  return `hace ${d} días`
}

// Nombres de categorías: se sustituyen por los del hogar al cargar datos.
let CAT_LABEL = { casa: 'Casa', cocina: 'Cocina', bebe: 'Bebé', escuela: 'Escuela', salud: 'Salud', mascotas: 'Mascotas', compras: 'Compras', otros: 'Otros' }
let SHOP_LABEL = { frutas: 'Frutas', verduras: 'Verduras', lacteos: 'Lácteos y huevos', panaderia: 'Panadería', carnes: 'Carnes y pescado', bebe: 'Bebé', limpieza: 'Limpieza', despensa: 'Despensa', otros: 'Otros' }
const REC_LABEL = { none: 'Una vez', daily: 'Diaria', weekdays: 'L–V', weekly: 'Semanal', monthly: 'Mensual', custom: 'Cada X días' }
const MEMBER_COLORS = ['#2563EB', '#E11D48', '#059669', '#D97706', '#7C3AED', '#0891B2', '#DB2777', '#4D7C0F']

// action opcional: { label, run } muestra un botón (p. ej. «Deshacer»).
// ---- ventanas de confirmación con el diseño de la app ----
// Sustituyen a confirm() y prompt() del navegador. Devuelven una promesa:
// askConfirm → true/false; askText → texto o null si se cancela.
function openDialog({ title, message = '', okLabel = 'Aceptar', danger = false, input = null }) {
  return new Promise((resolve) => {
    const host = document.createElement('div')
    host.className = 'dialog-overlay'
    host.innerHTML = `
      <div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dialogTitle">
        <h2 id="dialogTitle">${esc(title)}</h2>
        ${message ? `<p>${esc(message)}</p>` : ''}
        ${input ? `<input class="dialog-input" type="${input.type || 'text'}" value="${esc(input.value || '')}" placeholder="${esc(input.placeholder || '')}" ${input.inputmode ? `inputmode="${input.inputmode}"` : ''} maxlength="${input.maxlength || 80}" />` : ''}
        <div class="dialog-actions">
          <button type="button" class="btn-ghost" data-act="cancel">Cancelar</button>
          <button type="button" class="${danger ? 'btn-danger' : 'btn-dark'}" data-act="ok">${esc(okLabel)}</button>
        </div>
      </div>`
    const previous = document.activeElement
    const field = host.querySelector('.dialog-input')
    const done = (ok) => {
      host.remove()
      document.removeEventListener('keydown', onKey, true)
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true })
      resolve(input ? (ok ? field.value : null) : ok)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); done(false) }
      if (e.key === 'Enter' && (field || document.activeElement?.dataset.act === 'ok')) { e.preventDefault(); done(true) }
    }
    host.addEventListener('click', (e) => {
      if (e.target === host) return done(false)
      const act = e.target.closest('[data-act]')?.dataset.act
      if (act) done(act === 'ok')
    })
    document.addEventListener('keydown', onKey, true)
    document.body.appendChild(host)
    setTimeout(() => (field || host.querySelector('[data-act="ok"]')).focus(), 30)
  })
}
const askConfirm = (title, message, opts = {}) => openDialog({ title, message, ...opts })
const askText = (title, message, input = {}, opts = {}) => openDialog({ title, message, input, ...opts })

function toast(msg, tone, action) {
  if (!msg) return
  const host = $('#toastHost')
  const el = document.createElement('div')
  el.className = 'toast ' + (tone === 'error' ? 'toast--error' : tone === 'ok' ? 'toast--ok' : '')
  el.setAttribute('role', tone === 'error' ? 'alert' : 'status')
  const text = document.createElement('span')
  text.textContent = msg
  el.appendChild(text)
  if (action) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'toast-action'
    btn.textContent = action.label
    btn.onclick = () => { el.remove(); action.run() }
    el.appendChild(btn)
  }
  host.appendChild(el)
  setTimeout(() => el.remove(), action ? 6000 : 3600)
}

// =========================================================
// 2. API
// =========================================================
const TOKEN_KEY = 'notehome.token'
const CODE_KEY = 'notehome.code'
const PROFILE_KEY = 'notehome.profile'
let TOKEN = localStorage.getItem(TOKEN_KEY)
let DATA = null
// Cada pantalla tiene su dirección (/compras, /tareas…): así funcionan el
// botón Atrás del móvil y los enlaces de las notificaciones.
// El panel vive en /inicio; «/» es la web pública (server/site.js).
const TAB_PATHS = { home: '/inicio', compras: '/compras', tareas: '/tareas', gastos: '/gastos', agenda: '/agenda', actividad: '/actividad' }
function tabFromPath(path) {
  return Object.keys(TAB_PATHS).find((tab) => TAB_PATHS[tab] === path.replace(/\/+$/, '')) || 'home'
}
let currentTab = tabFromPath(location.pathname)
let storeFilter = 'all'
let completionTaskId = null
let noteOptionsDraft = []
let deferredInstallPrompt = null

// Evita enviar dos veces la misma acción por un doble toque.
const inflight = new Set()
async function api(path, { method = 'GET', body } = {}) {
  const key = method + ' ' + path
  if (method !== 'GET') {
    if (inflight.has(key)) throw new Error('')
    inflight.add(key)
  }
  // Lo que podría quedar en cola lleva ya su id: si la red cae a mitad y la
  // petición sí llegó, el reintento no lo duplica.
  if (body && canQueue(path, method)) body = withClientIds(path, method, body)
  try {
    return await apiRequest(path, method, body)
  } catch (e) {
    if (e.offline && canQueue(path, method)) return queueAction(path, method, body)
    throw e
  } finally { if (method !== 'GET') inflight.delete(key) }
}
// ---- uso sin conexión ----
// Se guarda en el móvil la última información recibida. Sin red, la app la
// muestra y deja marcar compras, añadir productos, cambiar cantidades,
// completar tareas, apuntar gastos y pagos, y tocar la agenda y el menú: esas
// acciones se apuntan en una cola y se envían solas al volver la conexión.
// Lo creado sin red lleva un id hecho aquí («c-…») que el servidor respeta,
// así lo que se haga después sobre ello llega bien y un reintento no duplica.
const CACHE_KEY = 'notehome.cache'
const OUTBOX_KEY = 'notehome.outbox'
let isOffline = false

function saveCache() {
  try { if (DATA) localStorage.setItem(CACHE_KEY, JSON.stringify(DATA)) } catch { /* sin espacio o sin almacenamiento */ }
}
function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') } catch { return null }
}
function clearOfflineData() {
  try { localStorage.removeItem(CACHE_KEY); localStorage.removeItem(OUTBOX_KEY) } catch { /* nada */ }
}
function readOutbox() {
  try { const list = JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]'); return Array.isArray(list) ? list : [] } catch { return [] }
}
function writeOutbox(list) {
  try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(list)) } catch { /* nada */ }
}

function setOffline(on) {
  isOffline = on
  const banner = document.getElementById('offlineBanner')
  if (!banner) return
  const pending = readOutbox().length
  banner.hidden = !on && !pending
  banner.textContent = on
    ? `📡 Sin conexión · ves lo último guardado${pending ? ` · ${pending} cambio${pending === 1 ? '' : 's'} por enviar` : '. Lo que marques se enviará al volver.'}`
    : `Enviando ${pending} cambio${pending === 1 ? '' : 's'} guardado${pending === 1 ? '' : 's'}…`
}

// Acciones que se pueden hacer sin red.
const QUEUEABLE = [
  ['POST', /^\/shopping\/[^/]+\/(buy|undo)$/],
  ['POST', /^\/shopping\/bulk$/],
  ['PATCH', /^\/shopping\/[^/]+$/],
  ['POST', /^\/tasks\/[^/]+\/(complete|undo)$/],
  ['POST', /^\/expenses$/],
  ['POST', /^\/expenses\/[^/]+\/paid$/],
  ['POST', /^\/events$/],
  ['PATCH', /^\/events\/[^/]+$/],
  ['DELETE', /^\/events\/[^/]+$/],
  ['PUT', /^\/meals$/],
]
const newClientId = () => 'c-' + Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 20)

// Pone id a lo que se crea, antes de guardarlo en la cola.
function withClientIds(path, method, body) {
  if (method !== 'POST') return body
  if (path === '/shopping/bulk') return { ...body, items: (body.items || []).map((it) => ({ ...it, id: it.id || newClientId() })) }
  if (path === '/expenses' || path === '/events') return { ...body, id: body.id || newClientId() }
  return body
}
const canQueue = (path, method) => QUEUEABLE.some(([m, re]) => m === method && re.test(path))

// Refleja en pantalla, sin esperar al servidor, lo que se ha puesto en cola.
function applyLocal(path, method, body) {
  if (!DATA) return {}
  const now = new Date().toISOString()
  let m
  if ((m = path.match(/^\/shopping\/([^/]+)\/(buy|undo)$/))) {
    const item = DATA.shopping.find((i) => i.id === m[1])
    if (item) Object.assign(item, m[2] === 'buy' ? { status: 'bought', boughtBy: DATA.me.id, boughtAt: now } : { status: 'pending', boughtBy: null, boughtAt: null })
  } else if (path === '/shopping/bulk') {
    const items = (body.items || []).filter((it) => !DATA.shopping.some((i) => i.status === 'pending' && normName(i.name) === normName(it.name)))
    for (const it of items) {
      DATA.shopping.unshift({
        id: it.id, name: it.name, qty: it.qty || 1, unit: it.unit || 'ud',
        category: it.category || 'otros', stores: it.stores || [], store: (it.stores || [])[0] || '', note: '', priority: false,
        status: 'pending', addedBy: DATA.me.id, createdAt: now,
      })
    }
    return { count: items.length, skipped: (body.items || []).length - items.length }
  } else if ((m = path.match(/^\/shopping\/([^/]+)$/))) {
    const item = DATA.shopping.find((i) => i.id === m[1])
    if (item) Object.assign(item, body)
  } else if ((m = path.match(/^\/tasks\/([^/]+)\/(complete|undo)$/))) {
    const task = DATA.tasks.find((t) => t.id === m[1])
    if (task && m[2] === 'complete') {
      if (task.multiPerDay) task.completionsToday = (Number(task.completionsToday) || 0) + 1
      else Object.assign(task, { isDone: true, state: 'done', completedBy: DATA.me.id, completedAt: now })
    } else if (task) Object.assign(task, { isDone: false, state: 'today', completedBy: null, completedAt: null })
  } else if (path === '/expenses') {
    const paidBy = body.paidBy || null
    const splits = (body.splits || []).map((sp) => ({ memberId: sp.memberId, value: sp.value, paid: sp.memberId === paidBy, paidAt: sp.memberId === paidBy ? now : null }))
    const mine = splits.find((sp) => sp.memberId === DATA.me.id)
    DATA.expenses.unshift({
      id: body.id, title: body.title, total: body.total, recurring: false, cycleLabel: body.cycleLabel || '', splitMode: body.splitMode,
      visibility: body.visibility, createdBy: DATA.me.id, createdAt: now, paidBy, period: DATA.today.slice(0, 7), fixedId: null, hasReceipt: false,
      splits, allPaid: splits.every((sp) => sp.paid), paidCount: splits.filter((sp) => sp.paid).length, myPaid: Boolean(mine?.paid),
      myAmount: mine ? (body.splitMode === 'percent' ? (body.total * mine.value) / 100 : mine.value) : 0, canManage: true,
    })
  } else if ((m = path.match(/^\/expenses\/([^/]+)\/paid$/))) {
    const sp = DATA.expenses.find((e) => e.id === m[1])?.splits.find((x) => x.memberId === body.memberId)
    if (sp) Object.assign(sp, { paid: Boolean(body.paid), paidAt: body.paid ? now : null })
  } else if (path === '/events') {
    DATA.events = [...(DATA.events || []), { id: body.id, title: body.title, date: body.date, time: body.time || '', repeat: body.repeat || 'none', memberIds: body.memberIds || [], notes: body.notes || '', createdBy: DATA.me.id, canManage: true }]
  } else if ((m = path.match(/^\/events\/([^/]+)$/))) {
    if (method === 'DELETE') DATA.events = (DATA.events || []).filter((e) => e.id !== m[1])
    else Object.assign((DATA.events || []).find((e) => e.id === m[1]) || {}, body)
  } else if (path === '/meals') {
    DATA.meals = (DATA.meals || []).filter((x) => !(x.date === body.date && x.slot === body.slot))
    if (body.title) DATA.meals.push({ id: 'meal-' + body.date + body.slot, date: body.date, slot: body.slot, title: body.title, ingredients: body.ingredients || [] })
  }
  return {}
}

function queueAction(path, method, body) {
  body = withClientIds(path, method, body)
  const outbox = readOutbox()
  outbox.push({ path, method, body, at: Date.now() })
  writeOutbox(outbox)
  const result = applyLocal(path, method, body)
  saveCache()
  setOffline(true)
  if (DATA) renderAll()
  return { ok: true, queued: true, ...result }
}

// Envía la cola en orden. Si vuelve a fallar la red, se para y se reintenta
// más tarde; si el servidor rechaza una acción (p. ej. un producto que otro
// ya quitó), se descarta.
let flushing = false
async function flushOutbox() {
  if (flushing || !TOKEN) return
  flushing = true
  try {
    let outbox = readOutbox()
    if (outbox.length) setOffline(false)
    while (outbox.length) {
      const entry = outbox[0]
      try {
        await apiRequest(entry.path, entry.method, entry.body)
      } catch (e) {
        if (e.offline) { setOffline(true); return }
        console.warn('[sin conexión] acción descartada', entry.path, e.message)
      }
      outbox = readOutbox().slice(1)
      writeOutbox(outbox)
    }
    setOffline(false)
  } finally {
    flushing = false
  }
}

async function apiRequest(path, method, body) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (TOKEN) headers['Authorization'] = 'Bearer ' + TOKEN
  let res
  try {
    res = await fetch('/api' + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined })
  } catch {
    const error = new Error('Sin conexión con el servidor.')
    error.offline = true
    throw error
  }
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = null }
  // Un PIN incorrecto también responde 401, pero no es una sesión caducada.
  if (res.status === 401 && path !== '/auth/login') { doLogoutLocal(); throw new Error('Sesión caducada. Vuelve a entrar.') }
  if (res.status === 402 && data && data.upgrade) { offerUpgrade(data.feature); throw new Error('') }
  if (!res.ok) throw new Error((data && data.error) || 'No se pudo completar la acción.')
  return data
}

// =========================================================
// PLANES: Gratis y Completo (pago único por hogar)
// =========================================================
const isFull = () => !DATA || DATA.plan?.plan === 'full'
const PLAN_FEATURE_TEXT = {
  members: 'Más de 4 personas en casa',
  fixed: 'Los gastos fijos automáticos y el presupuesto mensual',
  receipts: 'Las fotos de tickets',
  menu: 'El menú semanal',
  rotation: 'Los turnos rotativos de tareas',
  export: 'Exportar los gastos a Excel',
}
const planPrice = () => {
  const full = DATA?.plans?.full || {}
  return ((full.priceCents || 0) / 100).toLocaleString('es-ES', { style: 'currency', currency: (full.currency || 'eur').toUpperCase() })
}
// Si la casa tiene el plan, ejecuta; si no, ofrece mejorarlo.
function withPlan(feature, run) {
  if (isFull()) return run()
  offerUpgrade(feature)
}
async function offerUpgrade(feature) {
  const isAdmin = DATA?.me?.role === 'admin'
  const what = PLAN_FEATURE_TEXT[feature] || 'Esto'
  const ok = await askConfirm(
    `${what}: plan Completo`,
    isAdmin
      ? `Tu casa está en el plan Gratis. El plan Completo lo desbloquea todo para toda la casa con un único pago de ${planPrice()}, sin cuotas.`
      : 'Tu casa está en el plan Gratis. Pídele a un administrador de la casa que active el plan Completo (pago único).',
    { okLabel: isAdmin ? 'Ver el plan Completo' : 'Entendido' },
  )
  if (ok && isAdmin) openPlanSheet()
}
function openPlanSheet() {
  const plans = DATA.plans || { free: { features: [] }, full: { features: [] } }
  const full = isFull()
  const source = DATA.plan?.source
  $('#modalBody').innerHTML = `
    <p class="hint" style="margin:0 0 0.8rem;">${full
      ? `Tu casa tiene el plan Completo${source === 'fundador' ? ' por ser de las primeras en usar Panel Hogar. ¡Gracias!' : '.'} Todo desbloqueado para todas las personas de casa.`
      : `Tu casa usa el plan Gratis. Con un único pago de <strong>${esc(planPrice())}</strong> desbloqueas todo, para siempre y para toda la casa.`}</p>
    <div class="plan-compare">
      <div class="plan-col ${full ? '' : 'is-current'}">
        <p class="plan-name">Gratis</p>
        <ul>${plans.free.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
      </div>
      <div class="plan-col ${full ? 'is-current' : ''}">
        <p class="plan-name">Completo · ${esc(planPrice())} una vez</p>
        <ul><li>Todo lo del plan Gratis</li>${plans.full.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
      </div>
    </div>
    ${plans.full.launchNote ? `<p class="hint">${esc(plans.full.launchNote)}</p>` : ''}
    ${full ? '' : `
      <div class="sheet-actions">
        ${DATA.me.role !== 'admin'
          ? '<p class="hint">Solo un administrador de la casa puede activarlo.</p>'
          : plans.checkout
            ? `<button type="button" class="btn-dark" onclick="startCheckout()">Pagar ${esc(planPrice())} y activar</button>`
            : `<p class="hint">El pago en línea se activará muy pronto.${plans.contactEmail ? ` Si quieres el plan ya, escríbenos a <a href="mailto:${esc(plans.contactEmail)}">${esc(plans.contactEmail)}</a>.` : ''}</p>`}
      </div>`}
  `
  openModal(full ? 'Plan Completo' : 'Mejorar el plan')
}
async function startCheckout() {
  try {
    const { url } = await api('/billing/checkout', { method: 'POST' })
    location.href = url
  } catch (e) { toast(e.message, 'error') }
}
// Vuelta del pago: el aviso de Stripe puede tardar unos segundos.
async function afterPaymentReturn() {
  const result = new URLSearchParams(location.search).get('pago')
  if (!result) return
  history.replaceState({}, '', location.pathname)
  if (result !== 'ok') return toast('Pago cancelado. No se ha cobrado nada.')
  toast('Pago recibido. Activando el plan Completo…', 'ok')
  for (let i = 0; i < 10 && !isFull(); i++) {
    await new Promise((r) => setTimeout(r, 2000))
    await loadData()
  }
  toast(isFull() ? '¡Listo! Tu casa ya tiene el plan Completo.' : 'El pago está hecho; el plan se activará en unos minutos.', 'ok')
}

// =========================================================
// 3. ACCESO
// =========================================================
// mode del teclado de PIN: 'login' (entrar), 'new' y 'confirm' (crear el
// PIN propio la primera vez que se entra con un PIN inicial).
const auth = { step: 'code', household: null, members: [], selected: null, pin: '', mode: 'login', newPin: '' }

// Hogares en los que se ha entrado desde este dispositivo, para no tener
// que escribir el código cada vez.
const HOUSES_KEY = 'notehome.households'
function savedHouseholds() {
  try {
    const list = JSON.parse(localStorage.getItem(HOUSES_KEY) || '[]')
    return Array.isArray(list) ? list.filter((h) => h && h.code) : []
  } catch { return [] }
}
function rememberHousehold(household) {
  if (!household || !household.code) return
  const rest = savedHouseholds().filter((h) => h.code !== household.code)
  const list = [{ code: household.code, name: household.name || household.code }, ...rest].slice(0, 8)
  try { localStorage.setItem(HOUSES_KEY, JSON.stringify(list)) } catch { /* sin almacenamiento */ }
}
async function forgetHousehold(index) {
  const h = savedHouseholds()[index]
  if (!h) return
  if (!(await askConfirm(`¿Quitar «${h.name}» de la lista de este dispositivo? Podrás volver a entrar con su código.`, '', { okLabel: 'Sí, seguir' }))) return
  try { localStorage.setItem(HOUSES_KEY, JSON.stringify(savedHouseholds().filter((x) => x.code !== h.code))) } catch { /* nada */ }
  if (localStorage.getItem(CODE_KEY) === h.code) { localStorage.removeItem(CODE_KEY); localStorage.removeItem(PROFILE_KEY) }
  showAuth(savedHouseholds().length ? 'houses' : 'welcome')
}
function renderAuthHouses() {
  $('#authHouseList').innerHTML = savedHouseholds().map((h, i) => `
    <div class="house-row">
      <button onclick="openSavedHousehold(${i})" class="member-btn">
        <span class="house-icon" aria-hidden="true">🏠</span>
        <div>
          <div class="m-name">${esc(h.name)}</div>
          <div class="m-role">Código ${esc(h.code)}</div>
        </div>
      </button>
      <button onclick="forgetHousehold(${i})" class="item-remove" aria-label="Quitar ${esc(h.name)} de la lista">×</button>
    </div>
  `).join('')
}
async function openSavedHousehold(index) {
  const h = savedHouseholds()[index]
  if (!h) return
  try {
    const found = await api('/households/lookup?code=' + encodeURIComponent(h.code), {})
    auth.household = found.household
    auth.members = found.members
    auth.selected = null
    rememberHousehold(found.household)
    showAuth('members')
  } catch (e) { toast(e.message, 'error') }
}
function authBackToHouses() {
  auth.selected = null
  auth.pin = ''
  showAuth(savedHouseholds().length ? 'houses' : 'code')
}

function showAuth(step) {
  auth.step = step || 'welcome'
  $('#app').classList.add('hidden')
  $('#authOverlay').classList.remove('hidden')
  $('#authHeader').classList.toggle('hidden', step === 'welcome')
  $('#authWelcome').classList.toggle('hidden', step !== 'welcome')
  $('#authHouses').classList.toggle('hidden', step !== 'houses')
  $('#authCode').classList.toggle('hidden', step !== 'code')
  $('#authMembers').classList.toggle('hidden', step !== 'members')
  $('#authPin').classList.toggle('hidden', step !== 'pin')
  $('#authCreate').classList.toggle('hidden', step !== 'create')
  $('#authOffline').classList.toggle('hidden', step !== 'offline')
  $('#codeError').classList.add('hidden')
  $('#pinError').classList.add('hidden')
  $('#createError').classList.add('hidden')
  if (step === 'houses') renderAuthHouses()
  $('#codeBackHouses').hidden = !savedHouseholds().length
  if (step !== 'pin') auth.mode = 'login'
  if (step === 'code') setTimeout(() => $('#codeInput').focus(), 100)
  if (step === 'members') renderAuthMembers()
  if (step === 'pin') renderAuthPin()
  if (step === 'create') setTimeout(() => $('#createHouseName').focus(), 100)
}

function authBackToCode() { auth.selected = null; auth.pin = ''; showAuth('code') }
function authBackToMembers() { auth.pin = ''; showAuth('members') }

async function lookupCode() {
  const code = $('#codeInput').value.trim().toUpperCase()
  if (!code) return showErr('codeError', 'Escribe el código del hogar.')
  try {
    const found = await api('/households/lookup?code=' + encodeURIComponent(code), {})
    auth.household = found.household
    auth.members = found.members
    rememberHousehold(found.household)
    showAuth('members')
  } catch (e) { showErr('codeError', e.message) }
}

function renderAuthMembers() {
  $('#authMembers').querySelector('#authMemberList').innerHTML = auth.members.map((m) => `
    <button onclick="pickMember('${m.id}')" class="member-btn tap-card">
      ${avatar(m, 46)}
      <div>
        <div class="m-name">${esc(m.name)}</div>
        <div class="m-role">${m.role === 'admin' ? 'Administra el hogar' : 'Miembro de la familia'}</div>
      </div>
    </button>
  `).join('') || '<p style="color:var(--muted-2);text-align:center;">No hay perfiles todavía.</p>'
}

function pickMember(id) { const m = auth.members.find((x) => x.id === id); if (!m) return; auth.selected = m; auth.pin = ''; auth.mode = 'login'; showAuth('pin') }

function renderAuthPin() {
  const m = auth.selected
  const creating = auth.mode !== 'login'
  $('#authPinHead').innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:0.5rem;margin-bottom:0.4rem;">${avatar(m, 64)}<p style="font-weight:800;color:var(--ink);font-size:1.05rem;">${creating ? `Hola, ${esc(m.name)}` : esc(m.name)}</p></div>`
  $('#pinHint').textContent = auth.mode === 'new'
    ? 'Es tu primera vez: crea tu propio PIN de 4 dígitos.'
    : auth.mode === 'confirm' ? 'Repite tu nuevo PIN para confirmarlo.' : 'Escribe tu PIN de 4 dígitos'
  $('#pinBackBtn').textContent = creating ? 'Salir' : '← Elegir otro perfil'
  renderPinDots()
  const letters = { 2: 'ABC', 3: 'DEF', 4: 'GHI', 5: 'JKL', 6: 'MNO', 7: 'PQRS', 8: 'TUV', 9: 'WXYZ' }
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫']
  $('#pinPad').innerHTML = keys.map((k) => {
    if (!k) return '<span class="pin-key is-empty" aria-hidden="true"></span>'
    if (k === '⌫') return `<button type="button" onclick="pinKey('⌫')" class="pin-key is-text" aria-label="Borrar">Borrar</button>`
    return `<button type="button" onclick="pinKey('${k}')" class="pin-key"><b>${k}</b>${letters[k] ? `<small>${letters[k]}</small>` : ''}</button>`
  }).join('')
}

function renderPinDots(error) {
  const dots = $('#pinDots')
  dots.querySelectorAll('span').forEach((dot, i) => dot.classList.toggle('is-on', i < auth.pin.length))
  dots.setAttribute('aria-label', `PIN: ${auth.pin.length} de 4 dígitos`)
  if (error) {
    dots.classList.remove('is-error')
    void dots.offsetWidth
    dots.classList.add('is-error')
    if (navigator.vibrate) navigator.vibrate(120)
  }
}

// Teclado físico en el PIN (tablet con teclado u ordenador).
document.addEventListener('keydown', (e) => {
  if (auth.step !== 'pin' || $('#authPin').classList.contains('hidden')) return
  if (/^\d$/.test(e.key)) pinKey(e.key)
  else if (e.key === 'Backspace') pinKey('⌫')
  else if (e.key === 'Enter') pinKey('→')
})

function pinKey(k) {
  if (k === '⌫') { auth.pin = auth.pin.slice(0, -1) }
  else if (k === '→') { submitPin() }
  else if (auth.pin.length < 4) { auth.pin += k }
  renderPinDots()
  // Los PIN son de 4 dígitos: al completar el cuarto se envía solo.
  if (auth.pin.length === 4) submitPin()
}

function pinBack() {
  if (auth.mode === 'login') return authBackToMembers()
  // Crear el PIN es obligatorio: «Salir» cierra la sesión del PIN inicial.
  api('/auth/logout', { method: 'POST' }).catch(() => {})
  TOKEN = null
  localStorage.removeItem(TOKEN_KEY)
  DATA = null
  auth.mode = 'login'
  if (auth.members.length) authBackToMembers()
  else authBackToHouses()
}

function startNewPin(member) {
  auth.selected = member
  auth.pin = ''
  auth.newPin = ''
  auth.mode = 'new'
  showAuth('pin')
}

async function submitNewPin() {
  const pin = auth.pin
  auth.pin = ''
  if (auth.mode === 'new') {
    auth.newPin = pin
    auth.mode = 'confirm'
    renderAuthPin()
    return
  }
  if (pin !== auth.newPin) {
    auth.mode = 'new'
    renderAuthPin()
    return showErr('pinError', 'Los dos PIN no coinciden. Vuelve a empezar.')
  }
  try {
    await api('/me', { method: 'PATCH', body: { pin } })
    auth.mode = 'login'
    await enterApp(TOKEN)
    toast('¡Listo! Ya tienes tu propio PIN.', 'ok')
  } catch (e) {
    auth.mode = 'new'
    renderAuthPin()
    showErr('pinError', e.message)
  }
}

let pinSubmitting = false
async function submitPin() {
  if (!auth.selected || pinSubmitting) return
  if (auth.pin.length !== 4) return showErr('pinError', 'El PIN tiene 4 dígitos.')
  $('#pinError').classList.add('hidden')
  pinSubmitting = true
  try {
    if (auth.mode !== 'login') return await submitNewPin()
    const result = await api('/auth/login', { method: 'POST', body: { code: auth.household.code, memberId: auth.selected.id, pin: auth.pin } })
    localStorage.setItem(CODE_KEY, result.household.code)
    localStorage.setItem(PROFILE_KEY, auth.selected.id)
    rememberHousehold(result.household)
    if (result.member.mustChangePin) {
      TOKEN = result.token
      localStorage.setItem(TOKEN_KEY, result.token)
      return startNewPin(result.member)
    }
    await enterApp(result.token)
  } catch (e) {
    showErr('pinError', e.message)
    auth.pin = ''
    renderPinDots(true)
  } finally {
    pinSubmitting = false
  }
}

function showCreateHousehold() { showAuth('create') }

async function submitCreateHousehold() {
  const householdName = $('#createHouseName').value.trim()
  const name = $('#createName').value.trim()
  const pin = $('#createPin').value.trim()
  if (!householdName) return showErr('createError', 'Ponle nombre al hogar.')
  if (!name) return showErr('createError', 'Escribe tu nombre.')
  if (!/^\d{4}$/.test(pin)) return showErr('createError', 'El PIN debe tener 4 dígitos.')
  try {
    const result = await api('/setup', { method: 'POST', body: { householdName, name, pin, color: MEMBER_COLORS[0] } })
    rememberHousehold({ code: result.code, name: householdName })
    localStorage.setItem(CODE_KEY, result.code)
    localStorage.setItem(PROFILE_KEY, result.member.id)
    await enterApp(result.token)
  } catch (e) { showErr('createError', e.message) }
}

function showErr(id, msg) { const el = document.getElementById(id); el.textContent = msg; el.classList.remove('hidden') }

function showApp() {
  $('#authOverlay').classList.add('hidden')
  $('#app').classList.remove('hidden')
}

async function enterApp(token) {
  auth.pin = ''
  auth.newPin = ''
  TOKEN = token
  localStorage.setItem(TOKEN_KEY, token)
  showApp()
  await loadData()
  connectSSE()
  maybeShowTutorial()
}

function doLogoutLocal() {
  clearOfflineData()
  TOKEN = null
  localStorage.removeItem(TOKEN_KEY)
  DATA = null
  autoResume()
}

// Reanuda el acceso recordando el código y el perfil: si hay código guardado
// (o en la URL ?casa=CODIGO), salta la pantalla de código y va directo al PIN.
async function autoResume() {
  $('#app').classList.add('hidden')
  $('#authOverlay').classList.remove('hidden')

  const urlCode = new URLSearchParams(location.search).get('casa')
  if (urlCode) {
    localStorage.setItem(CODE_KEY, urlCode.trim().toUpperCase())
    history.replaceState({}, '', location.pathname)
  }

  // Desde la web pública: «Crear mi hogar gratis».
  if (new URLSearchParams(location.search).has('crear')) {
    history.replaceState({}, '', location.pathname)
    return showAuth('create')
  }
  const code = localStorage.getItem(CODE_KEY) || ''
  const profile = localStorage.getItem(PROFILE_KEY) || ''
  if (code) {
    try {
      const found = await api('/households/lookup?code=' + encodeURIComponent(code), {})
      rememberHousehold(found.household)
      auth.household = found.household
      auth.members = found.members
      auth.selected = profile ? found.members.find((m) => m.id === profile) || null : null
      auth.pin = ''
      showAuth(auth.selected ? 'pin' : 'members')
      return
    } catch {
      localStorage.removeItem(CODE_KEY)
      localStorage.removeItem(PROFILE_KEY)
    }
  }
  showAuth(savedHouseholds().length ? 'houses' : 'welcome')
}

// =========================================================
// 4. DATOS Y RENDER
// =========================================================
// Si llegan varias recargas a la vez (la propia acción + el aviso en
// tiempo real), se hace una sola petición y, como mucho, otra al final.
let loading = null
let reloadAgain = false
function loadData() {
  if (loading) { reloadAgain = true; return loading }
  loading = (async () => {
    do {
      reloadAgain = false
      try {
        if (readOutbox().length) await flushOutbox()
        DATA = await api('/bootstrap')
        saveCache()
        if (isOffline) setOffline(false)
        renderAll()
      } catch (e) {
        if (!TOKEN) return
        // Sin red no se molesta con avisos: la franja de arriba ya lo dice.
        if (e.offline && DATA) { setOffline(true); return }
        toast(e.message, 'error')
        return
      }
    } while (reloadAgain)
  })().finally(() => { loading = null })
  return loading
}

function me() { return DATA.me }
// Incluye a quien ya no vive en casa, para que su nombre siga saliendo en
// gastos e historial.
function memberById(id) { return DATA.members.find((m) => m.id === id) || (DATA.formerMembers || []).find((m) => m.id === id) }

function applyCategories() {
  if (!DATA || !DATA.categories) return
  CAT_LABEL = Object.fromEntries(DATA.categories.task.map((c) => [c.slug, c.label]))
  SHOP_LABEL = Object.fromEntries(DATA.categories.shop.map((c) => [c.slug, c.label]))
  SHOP_EMOJI = Object.fromEntries(DATA.categories.shop.map((c) => [c.slug, c.emoji || '📦']))
}

function renderAll() {
  applyCategories()
  renderHeader()
  renderBadges()
  renderView()
  // Si la hoja de familia/ajustes está abierta, también se refresca en vivo.
  const settings = $('#settingsOverlay')
  if (settings && !settings.classList.contains('hidden')) {
    renderSettings()
    loadReminderPreview()
  }
}

const TAB_TITLES = { compras: 'Compra', tareas: 'Tareas', gastos: 'Gastos', agenda: 'Agenda', actividad: 'Actividad' }
function renderHeader() {
  const meData = DATA.me
  const hour = new Date().getHours()
  const hello = hour < 13 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches'
  const isHome = currentTab === 'home'
  const today = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
  $('#headerEyebrow').textContent = isHome ? today.charAt(0).toUpperCase() + today.slice(1) : DATA.household.name
  $('#houseName').textContent = isHome ? `${hello}, ${meData.name}` : TAB_TITLES[currentTab] || DATA.household.name
  // Agenda, menú, actividad, familia y ajustes viven en el menú de tu perfil.
  const unread = currentTab === 'actividad' ? 0 : DATA.unread || 0
  $('#profileBar').innerHTML = `
    <button onclick="openSettings()" class="me-btn" aria-label="Tu menú: agenda, menú semanal, actividad, familia y ajustes${unread ? ` (${unread} novedades)` : ''}">
      ${avatar(meData, 40)}
      ${unread ? `<i class="me-dot">${unread > 9 ? '9+' : unread}</i>` : ''}
    </button>
  `
}

function switchProfile(id) {
  // Cambiar de perfil requiere PIN: volvemos a la pantalla de acceso con ese perfil.
  closeSettings()
  api('/auth/logout', { method: 'POST' }).catch(() => {})
  TOKEN = null
  localStorage.removeItem(TOKEN_KEY)
  DATA = null
  lookupAndPick(id)
}

async function lookupAndPick(id) {
  const code = localStorage.getItem(CODE_KEY) || ''
  if (code) {
    try {
      const found = await api('/households/lookup?code=' + code, {})
      auth.household = found.household
      auth.members = found.members
      auth.selected = found.members.find((m) => m.id === id) || null
      auth.pin = ''
      showAuth(auth.selected ? 'pin' : 'members')
      return
    } catch { /* seguimos */ }
  }
  showAuth('code')
}

function renderBadges() {
  const counts = {
    compras: DATA.shopping.filter((i) => i.status === 'pending').length,
    tareas: DATA.tasks.filter((t) => !t.isDone && (t.state === 'overdue' || t.state === 'today') && (!t.assignedTo || t.assignedTo === DATA.me.id)).length,
  }
  ;['home', 'compras', 'tareas', 'gastos'].forEach((t) => {
    const el = document.getElementById('nb-' + t)
    if (!el) return
    const n = counts[t] || 0
    el.textContent = n > 99 ? '99+' : n
    el.hidden = !n
    const btn = el.closest('.bottom-btn')
    if (btn) {
      const label = btn.querySelector('span:last-child')?.textContent || ''
      btn.setAttribute('aria-label', n ? `${label}, ${n} pendientes` : label)
    }
  })
  updateFab()
  updateBottomNav()
}

// «Añadir» abre una sola hoja para tarea, gasto o compra. En Compra no hace
// falta: la barra de añadir ya está a mano.
function updateFab() {
  const host = document.getElementById('fabHost')
  if (!host) return
  host.classList.toggle('hidden', !['home', 'tareas', 'gastos', 'agenda'].includes(currentTab))
}

// Marca el botón activo de la barra inferior según la pantalla y el botón
// de volver del header (solo visible fuera de la pantalla de inicio).
function updateBottomNav() {
  // La campana de Actividad de la cabecera cambia según la pantalla y las novedades.
  if (DATA) renderHeader()
  document.querySelectorAll('.bottom-btn[data-tab]').forEach((btn) => {
    const active = btn.dataset.tab === currentTab
    btn.classList.toggle('is-active', active)
    if (active) btn.setAttribute('aria-current', 'page')
    else btn.removeAttribute('aria-current')
  })
  const backBtn = document.getElementById('headerBackBtn')
  // Volver solo hace falta en las pantallas que se abren desde el menú del perfil.
  if (backBtn) backBtn.hidden = !['agenda', 'actividad'].includes(currentTab)
  const dot = document.getElementById('navActivityDot')
  if (dot) dot.hidden = !(DATA && DATA.unread && currentTab !== 'actividad')
}

function switchTab(tab, { fromHistory = false } = {}) {
  const leavingActivity = currentTab === 'actividad'
  if (!fromHistory && tab !== currentTab) history.pushState({ tab }, '', TAB_PATHS[tab] || '/inicio')
  currentTab = tab
  // Al entrar o salir de Actividad se marca todo como visto (también lo
  // que llegó mientras se estaba mirando).
  if ((tab === 'actividad' || leavingActivity) && DATA && DATA.unread) {
    DATA.unread = 0
    api('/activity/seen', { method: 'POST' }).catch(() => {})
  }
  renderBadges()
  renderView()
  if (tab !== 'home') document.getElementById('viewContainer').scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function goHome() {
  switchTab('home')
}

// Ventanas abiertas, de la más alta a la más baja: Atrás y Escape cierran
// primero la de arriba en vez de cambiar de pantalla.
function closeTopOverlay() {
  if (!$('#modalOverlay').classList.contains('hidden')) { closeModal(); return true }
  if (!$('#settingsOverlay').classList.contains('hidden')) { closeSettings(); return true }
  return false
}
window.addEventListener('popstate', () => {
  if (!DATA) return
  if (closeTopOverlay()) {
    // Se deshace el paso atrás: la persona sigue en la misma pantalla.
    history.pushState({ tab: currentTab }, '', TAB_PATHS[currentTab] || '/inicio')
    return
  }
  switchTab(tabFromPath(location.pathname), { fromHistory: true })
})
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && DATA) closeTopOverlay() })

function renderView() {
  const navGrid = document.getElementById('navCards')
  const view = $('#viewContainer')
  if (currentTab === 'home') {
    navGrid.hidden = false
    view.hidden = true
    view.innerHTML = ''
    $('#homeToday').innerHTML = renderHomeToday()
    return
  }
  navGrid.hidden = true
  view.hidden = false
  const c = view
  // Conserva el foco y lo escrito si llega una actualización en tiempo real
  // mientras alguien está escribiendo en la lista de compras.
  const active = document.activeElement
  const focusedId = active && c.contains(active) && active.id ? active.id : null
  const caret = focusedId ? active.selectionStart : null
  const value = focusedId ? active.value : null
  if (currentTab === 'compras') c.innerHTML = renderShopping()
  else if (currentTab === 'tareas') c.innerHTML = renderTasks()
  else if (currentTab === 'gastos') c.innerHTML = renderExpenses()
  else if (currentTab === 'actividad') c.innerHTML = renderActivity()
  else if (currentTab === 'agenda') c.innerHTML = renderAgenda()
  if (focusedId) {
    const el = document.getElementById(focusedId)
    if (el) {
      if (value != null && 'value' in el) el.value = value
      el.focus()
      try { if (caret != null) el.setSelectionRange(caret, caret) } catch { /* no soportado */ }
    }
  }
}

// =========================================================
// 5. VISTA COMPRAS
// =========================================================
// Se escribe como se habla («2 leche, pan y 1 kg de tomates»): la app separa
// los productos, entiende la cantidad y propone la categoría (lo que recuerda
// el hogar, si no el diccionario de public/product-dictionary.json).

let shopText = ''          // lo escrito en la barra (sobrevive a las recargas)
let shopDraftCats = {}     // categoría elegida a mano en la vista previa, por índice
let shopView = (() => { try { return localStorage.getItem('notehome.shopView') || 'aisle' } catch { return 'aisle' } })()
let SHOP_EMOJI = {}
let DICT_RULES = null

const normName = (value) => String(value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim()

// El diccionario se descarga una vez; mientras llega, la categoría sale de la
// memoria del hogar o queda en «Otros».
fetch('/product-dictionary.json')
  .then((res) => (res.ok ? res.json() : null))
  .then((dict) => {
    if (!dict) return
    const rules = []
    for (const [cat, words] of Object.entries(dict)) if (Array.isArray(words)) words.forEach((w) => rules.push([normName(w), cat]))
    DICT_RULES = rules.sort((a, b) => b[0].length - a[0].length)
    if (DATA && currentTab === 'compras') updateShopPreview()
  })
  .catch(() => {})

function guessShopCategory(name) {
  const key = normName(name)
  const remembered = (DATA.productMemory || []).find((m) => normName(m.name) === key)
  if (remembered && SHOP_LABEL[remembered.category]) return { cat: remembered.category }
  for (const [word, cat] of DICT_RULES || []) {
    // Las palabras cortas («pan», «sal», «té») solo cuentan enteras.
    const pattern = word.length <= 3 ? '(^| )' + word + '(s|es)?( |$)' : '(^| )' + word
    if (SHOP_LABEL[cat] && new RegExp(pattern).test(key)) return { cat }
  }
  return { cat: 'otros', unknown: true }
}

function normShopUnit(u) {
  u = normName(u).replace(/\.$/, '')
  if (!u) return 'ud'
  if (/^(kg|kgs|kilos?)$/.test(u)) return 'kg'
  if (/^(g|gr|grs|gramos?)$/.test(u)) return 'g'
  if (/^(l|lt|litros?)$/.test(u)) return 'L'
  if (/^(ml|mililitros?)$/.test(u)) return 'ml'
  if (/^(paquetes?|paq|packs?)$/.test(u)) return 'paquete'
  if (/^latas?$/.test(u)) return 'lata'
  if (/^botellas?$/.test(u)) return 'botella'
  if (/^docenas?$/.test(u)) return 'docena'
  if (/^bolsas?$/.test(u)) return 'bolsa'
  if (/^cajas?$/.test(u)) return 'caja'
  if (/^botes?$/.test(u)) return 'bote'
  return null
}

// «2 leche», «1 kg de tomates», «papel higiénico x2», «leche»
function parseShopEntry(raw) {
  let text = raw.trim().replace(/\s+/g, ' ')
  if (!text) return null
  let qty = 1
  let unit = 'ud'
  let m = text.match(/^(\d+(?:[.,]\d+)?)\s*([a-záéíóúñ.]+)?\s+(?:de\s+)?(.+)$/i)
  if (m) {
    const parsedUnit = m[2] ? normShopUnit(m[2]) : 'ud'
    if (parsedUnit) {
      qty = Number(m[1].replace(',', '.'))
      unit = parsedUnit
      text = m[3]
    } else {
      // «2 manzanas», «2 leche de avena»: lo que sigue al número es el
      // producto entero, no una unidad.
      qty = Number(m[1].replace(',', '.'))
      text = text.replace(/^\d+(?:[.,]\d+)?\s*/, '')
    }
  } else if ((m = text.match(/^(.+?)\s*x\s*(\d+(?:[.,]\d+)?)$/i))) {
    text = m[1]
    qty = Number(m[2].replace(',', '.'))
  }
  const name = text.charAt(0).toUpperCase() + text.slice(1)
  // Sin cantidad escrita, se usa la última que se puso para este producto.
  const remembered = (DATA.productMemory || []).find((p) => normName(p.name) === normName(name))
  if (qty === 1 && unit === 'ud' && remembered && (remembered.qty !== 1 || remembered.unit !== 'ud') && !/^\d/.test(raw.trim()) && !/x\s*\d/i.test(raw)) {
    qty = remembered.qty
    unit = remembered.unit
  }
  return { name, qty: Math.max(0.01, qty || 1), unit }
}

function parseShopText(value) {
  return String(value || '').split(/,|\n|;|\s+y\s+/i).map(parseShopEntry).filter(Boolean).slice(0, 30)
}

function fmtQty(qty, unit) {
  const n = Number(qty) || 1
  const shown = n.toLocaleString('es-ES', { maximumFractionDigits: 2 })
  return !unit || unit === 'ud' ? shown : `${shown} ${unit}`
}
function qtyLabel(qty, unit) { return (!unit || unit === 'ud') && Number(qty) === 1 ? '' : fmtQty(qty, unit) }
function qtyStep(unit) { return unit === 'g' || unit === 'ml' ? 100 : unit === 'kg' || unit === 'L' ? 0.5 : 1 }

function itemStores(item) {
  if (Array.isArray(item.stores) && item.stores.length) return item.stores
  return item.store ? [item.store] : []
}
function knownStores() {
  const values = [...(DATA.stores || []), ...DATA.shopping.flatMap((i) => itemStores(i))]
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'))
}
function filterByStore(list) {
  if (storeFilter === 'all') return list
  if (storeFilter === '__none') return list.filter((i) => !itemStores(i).length)
  return list.filter((i) => itemStores(i).includes(storeFilter))
}
function setStoreFilter(value) { storeFilter = value; renderView() }
function setShopView(value) {
  shopView = value
  try { localStorage.setItem('notehome.shopView', value) } catch { /* sin almacenamiento */ }
  renderView()
}
function canRemoveItem(item) { return DATA.me.role === 'admin' || item.addedBy === DATA.me.id }
function shopCat(slug) { return { emoji: SHOP_EMOJI[slug] || '📦', name: SHOP_LABEL[slug] || 'Otros' } }

function frequentSuggestions() {
  const pending = new Set(DATA.shopping.filter((i) => i.status === 'pending').map((i) => normName(i.name)))
  return (DATA.shopSuggestions || []).filter((s) => !pending.has(normName(s.name))).slice(0, 8)
}

// ---- barra de añadir ----
function shopPreviewHtml() {
  const parsed = parseShopText(shopText)
  if (!parsed.length) return ''
  return `
    <div class="shop-preview" aria-live="polite">
      ${parsed.map((p, i) => {
        const g = shopDraftCats[i] ? { cat: shopDraftCats[i] } : guessShopCategory(p.name)
        const c = shopCat(g.cat)
        const q = qtyLabel(p.qty, p.unit)
        return `<button type="button" class="pchip ${g.unknown ? 'is-unknown' : ''}" onclick="openShopCategoryPicker(${i})" aria-label="${esc(p.name)}: ${esc(g.unknown ? 'sin categoría' : c.name)}. Cambiar categoría">
          <span aria-hidden="true">${c.emoji}</span>${q ? `<span class="pchip-qty">${esc(q)}</span>` : ''}${esc(p.name)}<span class="pchip-cat">· ${g.unknown ? '¿categoría?' : esc(c.name)}</span>
        </button>`
      }).join('')}
      <p class="shop-preview-hint">Toca un producto para cambiar su categoría.</p>
    </div>`
}

function updateShopPreview() {
  const box = document.getElementById('shopPreview')
  if (!box) return
  box.innerHTML = shopPreviewHtml()
  const n = parseShopText(shopText).length
  const btn = document.getElementById('shopAddBtn')
  if (btn) {
    btn.disabled = !n
    btn.textContent = n > 1 ? String(n) : '+'
    btn.setAttribute('aria-label', n > 1 ? `Añadir ${n} productos` : 'Añadir')
  }
}
function shopTextChanged(value) {
  shopText = value
  shopDraftCats = {}
  updateShopPreview()
  scheduleSuggest()
}

function openShopCategoryPicker(index) {
  const p = parseShopText(shopText)[index]
  if (!p) return
  const current = shopDraftCats[index] || guessShopCategory(p.name).cat
  $('#modalBody').innerHTML = `
    <p class="hint" style="margin:0 0 0.8rem;">La app lo recordará para la próxima vez.</p>
    ${categoryGrid(current, (slug) => `pickDraftCategory(${index}, '${slug}')`)}
  `
  openModal(`¿Dónde va «${p.name}»?`)
}
function pickDraftCategory(index, slug) {
  shopDraftCats[index] = slug
  closeModal()
  updateShopPreview()
}

function categoryGrid(selected, onPick) {
  return `<div class="cat-grid">${(DATA.categories?.shop || []).map((c) => `
    <button type="button" class="cat-tile ${selected === c.slug ? 'is-active' : ''}" onclick="${onPick(c.slug)}" aria-pressed="${selected === c.slug}">
      <b aria-hidden="true">${esc(c.emoji || '📦')}</b>${esc(c.label)}
    </button>`).join('')}</div>`
}

async function addFromBar(e) {
  e.preventDefault()
  const parsed = parseShopText(shopText)
  if (!parsed.length) return
  const items = parsed.map((p, i) => ({
    name: p.name,
    qty: p.qty,
    unit: p.unit,
    category: shopDraftCats[i] || guessShopCategory(p.name).cat,
  }))
  await sendShopItems(items)
}

async function sendShopItems(items) {
  try {
    const result = await api('/shopping/bulk', { method: 'POST', body: { items } })
    shopText = ''
    shopDraftCats = {}
    await loadData()
    toast(result.count === 1 ? `«${items.length === 1 ? items[0].name : 'Producto'}» añadido` : `Añadidos ${result.count}${result.skipped ? ` · ${result.skipped} ya estaba${result.skipped > 1 ? 'n' : ''}` : ''}`, 'ok')
    const field = document.getElementById('quickShopInput')
    if (field) field.focus()
  } catch (err) { toast(err.message, 'error') }
}

function addSuggested(index) {
  const s = frequentSuggestions()[index]
  if (s) sendShopItems([{ name: s.name, qty: s.qty || 1, unit: s.unit || 'ud', category: s.category }])
}

// ---- menú semanal ----
// Comida y cena de cada día, con sus ingredientes. Un toque pasa los
// ingredientes a la lista de la compra (con categoría automática).
let shopMode = (() => { try { return localStorage.getItem('notehome.shopMode') || 'list' } catch { return 'list' } })()
let menuWeek = 0
const MEAL_SLOTS = [['comida', '☀️ Comida'], ['cena', '🌙 Cena']]

function setShopMode(mode) {
  if (mode === 'menu' && !isFull()) return offerUpgrade('menu')
  shopMode = mode
  try { localStorage.setItem('notehome.shopMode', mode) } catch { /* sin almacenamiento */ }
  renderView()
}
// Desde el menú del perfil: abre el menú semanal dentro de Compra.
function openWeeklyMenu() {
  if (!isFull()) return offerUpgrade('menu')
  if (currentTab === 'compras') return setShopMode('menu')
  shopMode = 'menu'
  try { localStorage.setItem('notehome.shopMode', 'menu') } catch { /* sin almacenamiento */ }
  switchTab('compras')
}
function mealAt(date, slot) { return (DATA.meals || []).find((m) => m.date === date && m.slot === slot) }
function menuWeekDays() {
  const today = dateOf(DATA.today)
  const monday = plusDays(DATA.today, -((today.getDay() + 6) % 7) + menuWeek * 7)
  return Array.from({ length: 7 }, (_, i) => plusDays(monday, i))
}

function renderMenu() {
  const days = menuWeekDays()
  const first = dateOf(days[0])
  const last = dateOf(days[6])
  const range = `${first.getDate()} ${first.toLocaleDateString('es-ES', { month: 'short' })} – ${last.getDate()} ${last.toLocaleDateString('es-ES', { month: 'short' })}`
  const weekMeals = days.flatMap((d) => MEAL_SLOTS.map(([slot]) => mealAt(d, slot))).filter(Boolean)
  const withIngredients = weekMeals.filter((m) => m.ingredients.length)
  const ingredientCount = withIngredients.reduce((n, m) => n + m.ingredients.length, 0)
  return `
    <div class="menu-head">
      <button type="button" class="menu-arrow" onclick="menuWeek--; renderView()" aria-label="Semana anterior">‹</button>
      <div><p class="menu-title">${menuWeek === 0 ? 'Esta semana' : menuWeek === 1 ? 'La semana que viene' : menuWeek === -1 ? 'La semana pasada' : 'Semana'}</p><p class="menu-range">${esc(range)}</p></div>
      <button type="button" class="menu-arrow" onclick="menuWeek++; renderView()" aria-label="Semana siguiente">›</button>
    </div>
    ${withIngredients.length ? `
      <div class="menu-cta">
        <button type="button" class="btn-primary" onclick="mealsToShopping(${JSON.stringify(withIngredients.map((m) => m.id)).replace(/"/g, '&quot;')})">🛒 Añadir a la lista los ${ingredientCount} ingredientes de la semana</button>
      </div>` : ''}
    ${days.map((day) => {
      const d = dateOf(day)
      return `
        <div class="group-head ${day === DATA.today ? 'is-today' : ''}"><b aria-hidden="true">${day === DATA.today ? '📍' : ''}</b> ${esc(d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' }))}<i></i></div>
        ${MEAL_SLOTS.map(([slot, label]) => {
          const meal = mealAt(day, slot)
          return `
            <button type="button" class="meal-row ${meal ? '' : 'is-empty'}" onclick="openMealSheet('${day}', '${slot}')">
              <span class="meal-slot">${label}</span>
              <span class="meal-copy">${meal ? `<span class="meal-title">${esc(meal.title)}</span>${meal.ingredients.length ? `<span class="meal-ing">${esc(meal.ingredients.slice(0, 4).join(', '))}${meal.ingredients.length > 4 ? '…' : ''}</span>` : ''}` : '<span class="meal-add">+ Añadir plato</span>'}</span>
            </button>`
        }).join('')}`
    }).join('')}
  `
}

let mealDraft = null
function openMealSheet(date, slot) {
  const meal = mealAt(date, slot)
  mealDraft = { date, slot, id: meal?.id || null, title: meal?.title || '', ingredients: (meal?.ingredients || []).join('\n') }
  renderMealSheet()
  const label = MEAL_SLOTS.find(([s]) => s === slot)[1]
  openModal(`${label} · ${dateOf(date).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' })}`)
}
function renderMealSheet() {
  const d = mealDraft
  const dishes = DATA.mealSuggestions || []
  $('#modalBody').innerHTML = `
    <label class="field"><span>Plato</span>
      <input id="mealTitle" type="text" maxlength="120" list="dishList" value="${esc(d.title)}" placeholder="Ej. Lentejas con chorizo" onchange="mealDishPicked(this.value)" />
    </label>
    <datalist id="dishList">${dishes.map((x) => `<option value="${esc(x.title)}"></option>`).join('')}</datalist>
    ${dishes.length ? `
      <p class="shop-mini-label">Platos de otras semanas</p>
      <div class="chip-row is-wrap" style="margin-bottom:0.7rem;">${dishes.slice(0, 8).map((x, i) => `<button type="button" class="suggestion" onclick="mealUseDish(${i})">${esc(x.title)}</button>`).join('')}</div>` : ''}
    <label class="field"><span>Ingredientes (uno por línea o separados por comas)</span>
      <textarea id="mealIngredients" rows="5" placeholder="lentejas&#10;chorizo&#10;2 zanahorias">${esc(d.ingredients)}</textarea>
    </label>
    <div class="sheet-actions">
      <button type="button" class="btn-dark" onclick="saveMeal(true)">Guardar y añadir ingredientes a la lista</button>
      <button type="button" class="btn-ghost" onclick="saveMeal(false)">Solo guardar el plato</button>
      ${d.id ? `<button type="button" class="btn-ghost" style="color:var(--rose);" onclick="removeMeal()">Quitar del menú</button>` : ''}
    </div>
  `
}
function mealDraftFromForm() {
  if (!mealDraft || !document.getElementById('mealTitle')) return
  mealDraft.title = $('#mealTitle').value
  mealDraft.ingredients = $('#mealIngredients').value
}
// Si se elige un plato ya conocido y no hay ingredientes, se rellenan.
function mealDishPicked(value) {
  const dish = (DATA.mealSuggestions || []).find((x) => normName(x.title) === normName(value))
  if (dish && !$('#mealIngredients').value.trim()) $('#mealIngredients').value = dish.ingredients.join('\n')
}
function mealUseDish(index) {
  const dish = (DATA.mealSuggestions || [])[index]
  if (!dish) return
  mealDraftFromForm()
  mealDraft.title = dish.title
  mealDraft.ingredients = dish.ingredients.join('\n')
  renderMealSheet()
}
function splitIngredients(text) {
  return String(text || '').split(/\n|,|;/).map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean)
}
async function saveMeal(addToList) {
  mealDraftFromForm()
  const d = mealDraft
  if (!d.title.trim()) return toast('Escribe el plato.', 'error')
  const ingredients = splitIngredients(d.ingredients)
  try {
    await api('/meals', { method: 'PUT', body: { date: d.date, slot: d.slot, title: d.title.trim(), ingredients } })
    await loadData()
    closeModal()
    if (addToList && ingredients.length) {
      const meal = mealAt(d.date, d.slot)
      if (meal) return mealsToShopping([meal.id])
    }
    toast('Plato guardado.', 'ok')
  } catch (e) { toast(e.message, 'error') }
}
async function removeMeal() {
  const d = mealDraft
  try {
    await api('/meals', { method: 'PUT', body: { date: d.date, slot: d.slot, title: '' } })
    closeModal()
    await loadData()
  } catch (e) { toast(e.message, 'error') }
}
async function mealsToShopping(ids) {
  try {
    const result = await api('/meals/to-shopping', { method: 'POST', body: { ids } })
    await loadData()
    toast(result.count
      ? `Añadidos ${result.count} ingrediente${result.count === 1 ? '' : 's'} a la lista${result.skipped ? ` · ${result.skipped} ya estaba${result.skipped === 1 ? '' : 'n'}` : ''}`
      : 'Esos ingredientes ya estaban en la lista.', 'ok')
  } catch (e) { toast(e.message, 'error') }
}

// ---- lista ----
function shopRow(i) {
  const bought = i.status === 'bought'
  const best = bought ? null : shopPrices ? itemBestOffer(i.id) : null
  const qty = qtyLabel(i.qty, i.unit)
  const sub = bought
    ? `${esc(memberById(i.boughtBy)?.name || 'Alguien')} · ${relTime(i.boughtAt)}`
    : [
        i.priority ? '<span class="meta-urgent">Urgente</span>' : '',
        qty ? esc(qty) : '',
        itemStores(i).length ? esc(itemStores(i).join(', ')) : '',
        best ? `más barato en ${esc(CHAIN_LABEL[best.chain] || best.chain)}` : '',
        i.note ? esc(i.note) : '',
      ].filter(Boolean).join(' · ')
  const price = bought ? '' : best ? `<span class="srow-price">${money(best.offer.cost)}</span>` : shopPricesLoading && !shopPrices ? skel('skel-chip') : ''
  return `
    <div class="srow-wrap" data-id="${i.id}" data-bought="${bought ? 1 : 0}">
      <div class="srow-bg" aria-hidden="true"><span class="srow-bg-yes">${bought ? '↺ A la lista' : '✓ Al carro'}</span><span class="srow-bg-no">Quitar ✕</span></div>
      <div class="srow ${bought ? 'is-bought' : ''}">
        <button type="button" class="srow-check" onclick="${bought ? `undoShopping('${i.id}')` : `toggleShopping('${i.id}')`}" aria-label="${bought ? 'Devolver a la lista' : 'Marcar como comprado'}: ${esc(i.name)}">✓</button>
        <button type="button" class="srow-main" onclick="openItemSheet('${i.id}')" aria-label="Editar ${esc(i.name)}">
          ${bought ? '' : itemThumbHtml(i)}
          <span class="srow-copy"><span class="srow-name">${esc(i.name)}</span>${sub ? `<span class="srow-sub">${sub}</span>` : ''}</span>
          ${price}
        </button>
      </div>
    </div>`
}

// Lista pendiente como texto para WhatsApp, por pasillos y con el filtro de tienda puesto.
function shoppingShareText() {
  const pending = filterByStore(DATA.shopping.filter((i) => i.status === 'pending'))
  const cats = DATA.categories?.shop || []
  const known = new Set(cats.map((c) => c.slug))
  const lines = [`🛒 *Lista de la compra* · ${DATA.household.name}${storeFilter !== 'all' ? ` (${storeFilter === '__none' ? 'sin tienda' : storeFilter})` : ''}`]
  for (const c of cats) {
    const items = pending
      .filter((i) => (known.has(i.category) ? i.category === c.slug : c.slug === 'otros'))
      .sort((a, b) => (b.priority - a.priority) || a.name.localeCompare(b.name, 'es'))
    if (!items.length) continue
    lines.push('', `${c.emoji || '📦'} *${c.label}*`)
    for (const i of items) {
      const qty = qtyLabel(i.qty, i.unit)
      const note = [itemStores(i).join(', '), i.note].filter(Boolean).join(' · ')
      lines.push(`• ${qty ? qty + ' ' : ''}${i.name}${i.priority ? ' ❗' : ''}${note ? ` _(${note})_` : ''}`)
    }
  }
  return lines.join('\n')
}
function shareShoppingWhatsApp() {
  window.open(`https://wa.me/?text=${encodeURIComponent(shoppingShareText())}`, '_blank', 'noopener')
}

// ---- precios dentro de la compra: sugerencias, tiendas y precio por producto ----
const CHAIN_LABEL = { mercadona: 'Mercadona', dia: 'Dia', ahorramas: 'Ahorramas' }
const chainDot = (c) => `<span class="chain-dot chain-${esc(c)}" aria-hidden="true"></span>`
const skel = (cls = '') => `<span class="skel ${cls}" aria-hidden="true"></span>`
// Foto del producto (solo Mercadona la publica) o, si no, el icono del pasillo.
function productThumb(p, size = 44) {
  if (p && p.thumb) return `<img class="pthumb" src="${esc(p.thumb)}" alt="" loading="lazy" width="${size}" height="${size}" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'pthumb pthumb-icon',textContent:'${shopCat(p.cat).emoji}'}))" />`
  return `<span class="pthumb pthumb-icon" aria-hidden="true">${shopCat(p?.cat).emoji}</span>`
}

/* Precio de cada producto de la lista (idea 3): se pide en segundo plano y se guarda. */
let shopPrices = null
let shopPricesKey = ''
let shopPricesLoading = false
function pendingPriceKey() {
  return DATA.shopping.filter((i) => i.status === 'pending').map((i) => `${i.id}:${i.name}:${i.qty}:${i.unit}`).join('|')
}
async function refreshShopPrices(force = false) {
  const key = pendingPriceKey()
  if (!key || isOffline || shopPricesLoading || (!force && key === shopPricesKey)) return
  shopPricesLoading = true
  shopPricesKey = key
  try { shopPrices = await api('/prices/plan') } catch { shopPrices = null }
  shopPricesLoading = false
  if ((currentTab === 'compras' && shopMode === 'list') || currentTab === 'home') renderView()
}
function itemBestOffer(itemId) {
  const it = shopPrices?.items?.find((x) => x.id === itemId)
  if (!it) return null
  const chain = shopPrices.best?.assignment?.[itemId]
  const offers = Object.entries(it.offers)
  if (!offers.length) return null
  const [c, o] = chain && it.offers[chain] ? [chain, it.offers[chain]] : offers.sort((a, b) => a[1].cost - b[1].cost)[0]
  const withPhoto = o.thumb ? o : offers.map(([, x]) => x).find((x) => x.thumb)
  return { chain: c, offer: o, thumb: withPhoto?.thumb || '' }
}
function itemThumbHtml(item) {
  if (item.status !== 'pending' || !shopPrices) return ''
  const best = itemBestOffer(item.id)
  return best?.thumb ? `<img class="pthumb pthumb-sm" src="${esc(best.thumb)}" alt="" loading="lazy" width="36" height="36" onerror="this.remove()" />` : ''
}

/* Sugerencias mientras se escribe (idea 1). */
let suggestTimer = null
let suggestSeq = 0
let suggestItems = []
function scheduleSuggest() {
  const box = document.getElementById('shopSuggest')
  if (!box) return
  const parsed = parseShopText(shopText)
  clearTimeout(suggestTimer)
  // Barra vacía: lo de siempre, para añadirlo con un toque.
  if (!shopText.trim()) {
    const frequent = frequentSuggestions()
    suggestItems = []
    box.innerHTML = frequent.length && document.activeElement?.id === 'quickShopInput'
      ? `<div class="suggest-box usual-box"><p class="usual-label">Lo de siempre</p><div class="chip-row is-wrap">${frequent.map((x, i) => `<button type="button" class="suggestion" onmousedown="event.preventDefault()" onclick="addSuggested(${i})">+ ${esc(x.name)}</button>`).join('')}</div></div>`
      : ''
    return
  }
  if (parsed.length !== 1 || parsed[0].name.length < 2 || /[,;\n]/.test(shopText) || isOffline) { box.innerHTML = ''; suggestItems = []; return }
  const q = parsed[0].name
  const usual = usualMatches(q)
  box.innerHTML = suggestHtml(usual, null)
  suggestTimer = setTimeout(async () => {
    const seq = ++suggestSeq
    try {
      const r = await api(`/prices/search?q=${encodeURIComponent(q)}&limit=6`)
      if (seq !== suggestSeq || !document.getElementById('shopSuggest')) return
      suggestItems = r.items || []
      document.getElementById('shopSuggest').innerHTML = suggestHtml(usual, r)
    } catch { if (seq === suggestSeq && document.getElementById('shopSuggest')) document.getElementById('shopSuggest').innerHTML = suggestHtml(usual, { items: [] }) }
  }, 220)
}
// Lo que la casa ya ha comprado alguna vez y empieza igual.
function usualMatches(q) {
  const n = normName(q)
  return (DATA.productMemory || []).filter((m) => normName(m.name).includes(n)).slice(0, 2)
}
function suggestHtml(usual, result) {
  const items = result?.items || []
  const cheapest = Math.min(...items.filter((p) => p.refPrice).map((p) => p.refPrice))
  return `<div class="suggest-box" role="listbox" aria-label="Sugerencias">
    ${usual.map((m, i) => `<button type="button" class="sug-row" onmousedown="event.preventDefault()" onclick="addUsual(${i})">
      <span class="pthumb pthumb-icon" aria-hidden="true">${shopCat(m.category).emoji}</span>
      <span class="sug-copy"><span class="sug-name">${esc(m.name)}</span><span class="sug-sub"><span class="mini-tag tag-usual">Lo de siempre</span>${m.store ? ` ${esc(m.store)}` : ''}</span></span>
    </button>`).join('')}
    ${!result ? [1, 2, 3].map(() => `<div class="sug-row">${skel('skel-thumb')}<span class="sug-copy">${skel('skel-line w80')}${skel('skel-line w40')}</span>${skel('skel-line w20')}</div>`).join('') : ''}
    ${items.map((p, i) => `<button type="button" class="sug-row" onmousedown="event.preventDefault()" onclick="addSuggestProduct(${i})">
      ${productThumb(p)}
      <span class="sug-copy"><span class="sug-name">${esc(p.name)}</span>
        <span class="sug-sub">${p.refPrice === cheapest ? `<span class="mini-tag tag-best">Más barato por ${esc(p.refFormat || 'ud')}</span> ` : ''}${p.discounted ? '<span class="mini-tag tag-offer">Oferta</span> ' : ''}${p.refPrice ? `${money(p.refPrice)}/${esc(p.refFormat || 'ud')}` : ''}</span></span>
      <span class="sug-price">${money(p.price)}<small>${chainDot(p.chain)}${CHAIN_LABEL[p.chain]}</small></span>
    </button>`).join('')}
    ${result && !items.length && !usual.length ? '<p class="sug-empty">No lo encontramos en las tiendas. Pulsa «Añadir» para apuntarlo tal cual.</p>' : ''}
  </div>`
}
function hideComposerExtras() {
  if (document.activeElement?.id === 'quickShopInput') return
  const box = document.getElementById('shopSuggest')
  if (box && !shopText.trim()) box.innerHTML = ''
}
function addUsual(index) {
  const m = usualMatches(parseShopText(shopText)[0]?.name || '')[index]
  if (!m) return
  const typed = parseShopText(shopText)[0]
  sendShopItems([{ name: m.name, qty: typed?.qty || m.qty || 1, unit: typed?.unit || m.unit || 'ud', category: m.category }])
}
async function addSuggestProduct(index) {
  const p = suggestItems[index]
  const typed = parseShopText(shopText)[0]
  if (!p) return
  await addMarketProduct(p, typed?.qty || 1, typed?.unit || 'ud')
  shopText = ''
  shopDraftCats = {}
  const field = document.getElementById('quickShopInput')
  if (field) { field.value = ''; field.focus() }
  updateShopPreview()
}
// Apunta un producto concreto de una tienda y recuerda esa elección para comparar.
async function addMarketProduct(p, qty = 1, unit = 'ud') {
  try {
    const r = await api('/shopping/bulk', { method: 'POST', body: { items: [{ name: p.name, qty, unit, category: p.cat }] } })
    api('/prices/pick', { method: 'PUT', body: { name: p.name, chain: p.chain, sku: p.sku } }).catch(() => {})
    await loadData()
    toast(r.count ? `«${p.name}» añadido (${CHAIN_LABEL[p.chain]})` : `«${p.name}» ya estaba en la lista`, 'ok')
    return true
  } catch (e) { toast(e.message, 'error'); return false }
}

/* Explorar tiendas por pasillo (idea 2). */
const explore = { chain: '', cat: '', q: '', offers: false, items: [], hasMore: false, loading: false, seq: 0 }
let exploreTimer = null
function renderExploreShop() {
  const chains = shopPrices?.settings?.chains || Object.keys(CHAIN_LABEL)
  if (!explore.chain && !explore.offers) explore.chain = chains[0]
  const cats = DATA.categories?.shop || []
  return `
    <div class="explore">
      <div class="explore-chains" role="group" aria-label="Tienda">
        ${chains.map((c) => `<button type="button" class="chip-filter ${!explore.offers && explore.chain === c ? 'is-active' : ''}" aria-pressed="${!explore.offers && explore.chain === c}" onclick="setExplore({ chain: '${c}', offers: false })">${chainDot(c)}${CHAIN_LABEL[c]}</button>`).join('')}
        <button type="button" class="chip-filter ${explore.offers ? 'is-active' : ''}" aria-pressed="${explore.offers}" onclick="setExplore({ offers: true })">🏷️ Ofertas</button>
      </div>
      <div class="chip-row explore-cats" role="group" aria-label="Pasillo">
        <button type="button" class="chip-filter ${!explore.cat ? 'is-active' : ''}" aria-pressed="${!explore.cat}" onclick="setExplore({ cat: '' })">🛒 Todo</button>
        ${cats.filter((c) => c.slug !== 'otros').map((c) => `<button type="button" class="chip-filter ${explore.cat === c.slug ? 'is-active' : ''}" aria-pressed="${explore.cat === c.slug}" onclick="setExplore({ cat: '${c.slug}' })">${esc(c.emoji || '📦')} ${esc(c.label)}</button>`).join('')}
      </div>
      <input id="exploreSearch" type="search" class="quick-input" placeholder="Buscar en ${explore.offers ? 'las ofertas' : esc(CHAIN_LABEL[explore.chain] || 'la tienda')}…" value="${esc(explore.q)}" oninput="exploreSearchChanged(this.value)" aria-label="Buscar productos" />
      <div id="exploreGrid" class="explore-grid">${exploreGridHtml()}</div>
      <p class="price-credit">Precios de la tienda online del ${esc(priceDate(shopPrices?.capturedAt || ''))} (${esc(shopPrices?.source?.name || 'OpenCesta')}). Solo Mercadona publica fotos de sus productos.</p>
    </div>`
}
function exploreGridHtml() {
  const pendingNames = new Set(DATA.shopping.filter((i) => i.status === 'pending').map((i) => normName(i.name)))
  const cards = explore.items.map((p, i) => {
    const inList = pendingNames.has(normName(p.name))
    return `<article class="pcard">
      <div class="pcard-photo ${p.thumb ? 'has-img' : ''}">${p.thumb ? `<img src="${esc(p.thumb)}" alt="" loading="lazy" onerror="this.parentNode.textContent='${shopCat(p.cat).emoji}'" />` : `<span aria-hidden="true">${shopCat(p.cat).emoji}</span>`}</div>
      ${p.discounted ? '<span class="mini-tag tag-offer pcard-tag">Oferta</span>' : ''}
      <p class="pcard-name">${esc(p.name)}</p>
      ${explore.offers ? `<p class="pcard-chain">${chainDot(p.chain)}${CHAIN_LABEL[p.chain]}</p>` : ''}
      <div class="pcard-foot">
        <span><strong>${money(p.price)}</strong>${p.refPrice ? `<span class="pcard-ref">${money(p.refPrice)}/${esc(p.refFormat || 'ud')}</span>` : ''}</span>
        <button type="button" class="pcard-add ${inList ? 'is-added' : ''}" onclick="exploreAdd(${i})" aria-label="${inList ? 'Ya está en la lista' : 'Añadir'}: ${esc(p.name)}" ${inList ? 'disabled' : ''}>${inList ? '✓' : '+'}</button>
      </div>
    </article>`
  }).join('')
  const skeletons = explore.loading ? Array.from({ length: explore.items.length ? 4 : 8 }, () => `<div class="pcard" aria-hidden="true">${skel('skel-photo')}${skel('skel-line w80')}${skel('skel-line w40')}</div>`).join('') : ''
  const empty = !explore.loading && !explore.items.length ? '<p class="sug-empty" style="grid-column:1/-1;">No hay productos así aquí. Prueba otro pasillo u otra palabra.</p>' : ''
  const more = !explore.loading && explore.hasMore ? '<button type="button" class="btn-ghost explore-more" onclick="loadExplore(true)">Ver más productos</button>' : ''
  return cards + skeletons + empty + more
}
function setExplore(patch) {
  Object.assign(explore, patch)
  renderView()
  loadExplore()
}
function exploreSearchChanged(value) {
  explore.q = value
  clearTimeout(exploreTimer)
  exploreTimer = setTimeout(() => loadExplore(), 250)
}
async function loadExplore(more = false) {
  const seq = ++explore.seq
  explore.loading = true
  if (!more) explore.items = []
  const grid = () => document.getElementById('exploreGrid')
  if (grid()) grid().innerHTML = exploreGridHtml()
  const params = new URLSearchParams({ limit: '24', offset: String(more ? explore.items.length : 0) })
  if (explore.offers) params.set('offers', '1')
  else params.set('chain', explore.chain)
  if (explore.cat) params.set('cat', explore.cat)
  if (explore.q.trim()) params.set('q', explore.q.trim())
  try {
    const r = await api('/prices/search?' + params)
    if (seq !== explore.seq) return
    explore.items = more ? [...explore.items, ...r.items] : r.items
    explore.hasMore = r.hasMore
  } catch (e) {
    if (seq !== explore.seq) return
    toast(e.message || 'Hace falta conexión para ver las tiendas.', 'error')
  }
  explore.loading = false
  if (grid()) grid().innerHTML = exploreGridHtml()
}
async function exploreAdd(index) {
  const p = explore.items[index]
  if (p && (await addMarketProduct(p)) && document.getElementById('exploreGrid')) document.getElementById('exploreGrid').innerHTML = exploreGridHtml()
}

// =========================================================
// MODO «DE COMPRAS»
// =========================================================
// Tarjetas al estilo Tinder en el súper: a la derecha lo coges (con su precio
// y unidades), a la izquierda se queda pendiente. Al acabar, el total antes de
// pasar por caja y la opción de apuntarlo como gasto.
const trip = { store: '', deck: [], index: 0, done: [], skipped: [], history: [], drag: null }
const parseEuros = (v) => {
  const n = Number(String(v ?? '').replace(/\s|€/g, '').replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null
}
const tripQty = (q) => (Number(q) > 4 ? 1 : Number(q) || 1)
function tripTotal() { return trip.done.reduce((sum, d) => sum + (d.price || 0) * d.units, 0) }

function openTrip() {
  let el = document.getElementById('tripOverlay')
  if (!el) {
    el = document.createElement('div')
    el.id = 'tripOverlay'
    el.className = 'trip-overlay'
    el.setAttribute('role', 'dialog')
    el.setAttribute('aria-modal', 'true')
    el.setAttribute('aria-label', 'De compras')
    document.body.appendChild(el)
    document.addEventListener('keydown', tripKeys)
  }
  Object.assign(trip, { store: '', deck: [], index: 0, done: [], skipped: [], history: [] })
  tripNotified = false
  el.hidden = false
  document.body.classList.add('trip-open')
  renderTripStores()
}
function closeTrip() {
  const el = document.getElementById('tripOverlay')
  if (el) el.hidden = true
  document.body.classList.remove('trip-open')
  loadData()
}
function tripStores() {
  const chains = (shopPrices?.settings?.chains || Object.keys(CHAIN_LABEL)).map((c) => ({ label: CHAIN_LABEL[c], chain: c }))
  const others = knownStores().filter((s) => !chains.some((c) => normName(c.label) === normName(s))).map((s) => ({ label: s, chain: null }))
  return [...chains, ...others]
}
// Color de cada súper en la cuadrícula de tiendas.
const STORE_TINT = { mercadona: 'tint-mercadona', dia: 'tint-dia', ahorramas: 'tint-ahorramas' }
function renderTripStores() {
  const stores = tripStores()
  const pending = DATA.shopping.filter((i) => i.status === 'pending')
  const count = (s) => pending.filter((i) => !itemStores(i).length || itemStores(i).some((x) => normName(x) === normName(s.label))).length
  $('#tripOverlay').innerHTML = `
    <div class="trip-top"><button type="button" class="trip-close" onclick="closeTrip()" aria-label="Cerrar">✕</button><p class="trip-title">De compras</p><span></span></div>
    <div class="trip-body">
      <h2 class="trip-question">¿Dónde estás comprando?</h2>
      <p class="trip-sub">Te enseñaremos primero lo que toca en esa tienda.</p>
      <div class="trip-stores">
        ${stores.map((s, i) => `<button type="button" class="trip-store ${s.chain ? STORE_TINT[s.chain] : 'tint-other'}" onclick="startTrip(tripStores()[${i}].label)">
          <span class="trip-store-icon" aria-hidden="true">${s.chain ? s.label.charAt(0) : '🏪'}</span>
          <span class="trip-store-name">${esc(s.label)}</span>
          <span class="trip-store-count">${count(s)} producto${count(s) === 1 ? '' : 's'}</span>
        </button>`).join('')}
        <button type="button" class="trip-store tint-new" onclick="tripOtherStore()">
          <span class="trip-store-icon" aria-hidden="true">＋</span>
          <span class="trip-store-name">Otra tienda</span>
          <span class="trip-store-count">Lidl, el mercado…</span>
        </button>
      </div>
    </div>`
}
async function tripOtherStore() {
  const name = await askText('¿En qué tienda estás?', 'Se guardará para la próxima vez.', { placeholder: 'Ej. Lidl', maxlength: 60 }, { okLabel: 'Empezar' })
  if (name && name.trim()) startTrip(name.trim())
}

async function startTrip(store) {
  trip.store = store
  $('#tripOverlay').innerHTML = `
    <div class="trip-top"><button type="button" class="trip-close" onclick="closeTrip()" aria-label="Cerrar">✕</button><p class="trip-title">${esc(store)}</p><span></span></div>
    <div class="trip-stage"><div class="trip-card is-loading">${skel('skel-photo')}${skel('skel-line w80')}${skel('skel-line w40')}${skel('skel-big')}</div></div>`
  try {
    const r = await api('/prices/session?store=' + encodeURIComponent(store))
    trip.deck = r.items
  } catch {
    // Sin cobertura: lo pendiente, sin precios de referencia.
    trip.deck = DATA.shopping.filter((i) => i.status === 'pending').map((i) => ({ id: i.id, name: i.name, qty: i.qty, unit: i.unit, category: i.category, here: true, product: null, price: null, priceSource: null }))
  }
  trip.deck.forEach((c) => { c.units = tripQty(c.qty); c.refPrice = c.price })
  trip.index = 0
  if (!trip.deck.length) return renderTripSummary()
  renderTripCard()
}

function renderTripCard() {
  const card = trip.deck[trip.index]
  if (!card) return renderTripSummary()
  const left = trip.deck.length - trip.index
  const sourceText = card.priceSource === 'paid' ? 'Lo que pagasteis la última vez' : card.priceSource === 'online' ? 'Precio de la tienda online' : 'Escribe el precio del lineal'
  const cat = shopCat(card.category)
  const tint = (c) => 'aisle-' + (SHOP_EMOJI[c.category] ? c.category : 'otros')
  // Las dos siguientes asoman por debajo, como un mazo.
  const behind = trip.deck.slice(trip.index + 1, trip.index + 3)
  $('#tripOverlay').innerHTML = `
    <div class="trip-top">
      <button type="button" class="trip-close" onclick="finishTrip()" aria-label="Terminar">✕</button>
      <p class="trip-title">${esc(trip.store)}</p>
      <span class="trip-spent" aria-live="polite">${money(tripTotal())}</span>
    </div>
    <div class="trip-progress" aria-hidden="true"><i style="width:${Math.round((trip.index / trip.deck.length) * 100)}%"></i></div>
    <div class="trip-stage">
      ${behind.map((c, i) => `<div class="trip-card is-behind behind-${i + 1} ${tint(c)}" aria-hidden="true"></div>`).reverse().join('')}
      <article class="trip-card ${tint(card)}" id="tripCard" aria-label="${esc(card.name)}">
        <span class="trip-stamp trip-stamp-yes" aria-hidden="true">Lo cojo</span>
        <span class="trip-stamp trip-stamp-no" aria-hidden="true">No está</span>
        <div class="trip-card-head">
          <span class="trip-aisle">${cat.emoji} ${esc(cat.name)}</span>
          <span class="trip-count">${left === 1 ? 'Último' : `Quedan ${left}`}</span>
        </div>
        <div class="trip-art">
          <span class="trip-blob" aria-hidden="true"></span>
          ${card.product?.thumb ? `<img src="${esc(card.product.thumb)}" alt="" />` : `<span class="trip-emoji" aria-hidden="true">${cat.emoji}</span>`}
        </div>
        <div class="trip-text">
          ${card.here ? '' : '<span class="trip-other">De otra tienda</span>'}
          <h2 class="trip-name">${esc(card.name)}</h2>
          ${card.product ? `<p class="trip-product">${esc(card.product.name)}</p>` : ''}
        </div>
        <div class="trip-panel">
          <label class="trip-field"><span>Precio por unidad</span>
            <span class="trip-price"><input id="tripPrice" type="text" inputmode="decimal" autocomplete="off" value="${card.price ? card.price.toFixed(2).replace('.', ',') : ''}" placeholder="0,00" oninput="tripPriceChanged(this.value)" /><b>€</b></span>
            <small>${sourceText}</small>
          </label>
          <div class="trip-field"><span>Unidades</span>
            <span class="trip-qty" role="group" aria-label="Unidades">
              <button type="button" onclick="tripUnits(-1)" aria-label="Menos">−</button><span id="tripUnits">${card.units}</span><button type="button" onclick="tripUnits(1)" aria-label="Más">+</button>
            </span>
            <small>Total <strong id="tripLine">${card.price ? money(card.price * card.units) : '—'}</strong></small>
          </div>
        </div>
      </article>
      <div class="trip-actions">
        <button type="button" class="trip-btn trip-no" onclick="tripDecide('skip')" aria-label="No lo cojo: se queda pendiente">✕</button>
        <button type="button" class="trip-btn trip-undo" onclick="tripUndo()" aria-label="Deshacer" ${trip.history.length ? '' : 'disabled'}>↺</button>
        <button type="button" class="trip-btn trip-yes" onclick="tripDecide('buy')" aria-label="Lo cojo">✓</button>
      </div>
    </div>
    <p class="trip-hint">Desliza a la derecha si lo coges y a la izquierda si no está.</p>`
  bindTripSwipe()
}
function tripPriceChanged(value) {
  const card = trip.deck[trip.index]
  card.price = parseEuros(value)
  const line = document.getElementById('tripLine')
  if (line) line.textContent = card.price ? money(card.price * card.units) : '—'
}
function tripUnits(delta) {
  const card = trip.deck[trip.index]
  card.units = Math.max(1, Math.min(99, card.units + delta))
  document.getElementById('tripUnits').textContent = card.units
  document.getElementById('tripLine').textContent = card.price ? money(card.price * card.units) : '—'
}

function bindTripSwipe() {
  const el = document.getElementById('tripCard')
  if (!el) return
  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('input, button')) return
    trip.drag = { x: e.clientX, y: e.clientY, dx: 0 }
    el.setPointerCapture(e.pointerId)
    el.classList.add('is-dragging')
  })
  el.addEventListener('pointermove', (e) => {
    if (!trip.drag) return
    trip.drag.dx = e.clientX - trip.drag.x
    el.style.transform = `translateX(${trip.drag.dx}px) rotate(${trip.drag.dx / 18}deg)`
    el.style.setProperty('--yes', Math.max(0, Math.min(1, trip.drag.dx / 110)))
    el.style.setProperty('--no', Math.max(0, Math.min(1, -trip.drag.dx / 110)))
  })
  const end = () => {
    if (!trip.drag) return
    const dx = trip.drag.dx
    trip.drag = null
    el.classList.remove('is-dragging')
    if (dx > 110) return tripDecide('buy')
    if (dx < -110) return tripDecide('skip')
    el.style.transform = ''
    el.style.setProperty('--yes', 0)
    el.style.setProperty('--no', 0)
  }
  el.addEventListener('pointerup', end)
  el.addEventListener('pointercancel', end)
}
function tripKeys(e) {
  const el = document.getElementById('tripOverlay')
  if (!el || el.hidden || !document.getElementById('tripCard') || e.target.closest('input')) return
  if (e.key === 'ArrowRight') { e.preventDefault(); tripDecide('buy') }
  if (e.key === 'ArrowLeft') { e.preventDefault(); tripDecide('skip') }
}

function tripDecide(kind) {
  const card = trip.deck[trip.index]
  const el = document.getElementById('tripCard')
  if (!card || !el || el.classList.contains('is-leaving')) return
  const input = document.getElementById('tripPrice')
  if (input) card.price = parseEuros(input.value)
  el.classList.add('is-leaving')
  el.style.setProperty(kind === 'buy' ? '--yes' : '--no', 1)
  el.style.transform = `translateX(${kind === 'buy' ? 140 : -140}%) rotate(${kind === 'buy' ? 18 : -18}deg)`
  if (navigator.vibrate) navigator.vibrate(kind === 'buy' ? 18 : [8, 40, 8])
  if (kind === 'buy') {
    trip.done.push(card)
    api('/shopping/' + card.id + '/buy', { method: 'POST', body: { qty: card.units, store: trip.store, quiet: true, ...(card.price ? { price: card.price } : {}) } })
      .catch((err) => toast(err.message, 'error'))
  } else trip.skipped.push(card)
  trip.history.push(kind)
  trip.index++
  setTimeout(renderTripCard, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220)
}
async function tripUndo() {
  const kind = trip.history.pop()
  if (!kind) return
  trip.index--
  const card = trip.deck[trip.index]
  if (kind === 'buy') {
    trip.done = trip.done.filter((d) => d !== card)
    api('/shopping/' + card.id + '/undo', { method: 'POST' }).catch((err) => toast(err.message, 'error'))
  } else trip.skipped = trip.skipped.filter((d) => d !== card)
  renderTripCard()
}
async function finishTrip() {
  if (trip.index < trip.deck.length && !(await askConfirm('¿Terminar la compra?', 'Lo que no hayas deslizado se queda en la lista como pendiente.', { okLabel: 'Terminar' }))) return
  renderTripSummary()
}

let tripNotified = false
function renderTripSummary() {
  const total = tripTotal()
  const noPrice = trip.done.filter((d) => !d.price).length
  const pending = trip.deck.length - trip.done.length
  const estimate = trip.done.reduce((sum, d) => sum + (d.refPrice || 0) * d.units, 0)
  const units = trip.done.reduce((n, d) => n + d.units, 0)
  if (trip.done.length && !tripNotified) {
    tripNotified = true
    api('/shopping/trip', { method: 'POST', body: { store: trip.store, count: trip.done.length, total } }).catch(() => {})
  }
  const has = trip.done.length > 0
  const diff = estimate > 0 ? total - estimate : 0
  const rows = [
    ['Tienda', esc(trip.store)],
    ['Productos', `${trip.done.length}${units !== trip.done.length ? ` (${units} unidades)` : ''}`],
    ...(noPrice ? [['Sin precio', `${noPrice}`]] : []),
    ...(estimate > 0 ? [['La app estimaba', `${money(estimate)}${Math.abs(diff) > 0.05 ? ` <em class="${diff > 0 ? 'is-up' : 'is-down'}">${diff > 0 ? '+' : '−'}${money(Math.abs(diff))}</em>` : ''}`]] : []),
    ['Siguen pendientes', `${pending}`],
  ]
  $('#tripOverlay').innerHTML = `
    <div class="trip-top"><button type="button" class="trip-close" onclick="tripNotified = false; closeTrip()" aria-label="Cerrar">✕</button><p class="trip-title"></p><span></span></div>
    <div class="trip-body checkout">
      <div class="checkout-hero">
        <div class="checkout-art" aria-hidden="true"><span>${has ? '🛒' : '🧺'}</span></div>
        <h2 class="checkout-title">${has ? 'Antes de pasar por caja' : 'No has cogido nada'}</h2>
        <p class="checkout-sub">${has ? `Llevas <strong>${money(total)}</strong> en el carro` : 'Todo sigue en la lista como pendiente'}</p>
      </div>
      ${has ? `
        <section class="checkout-card" aria-label="Lo que llevas">
          ${trip.done.map((d) => {
            const cat = shopCat(d.category)
            return `<div class="checkout-item">
              <span class="checkout-thumb">${d.product?.thumb ? `<img src="${esc(d.product.thumb)}" alt="" loading="lazy" />` : `<span aria-hidden="true">${cat.emoji}</span>`}</span>
              <span class="checkout-copy">
                <span class="checkout-cat">${esc(cat.name)}</span>
                <span class="checkout-name">${esc(d.name)}</span>
                <span class="checkout-meta">${d.units} × ${d.price ? money(d.price) : 'sin precio'}</span>
              </span>
              <strong class="checkout-price">${d.price ? money(d.price * d.units) : '—'}</strong>
            </div>`
          }).join('')}
        </section>` : ''}
      <section class="checkout-card" aria-labelledby="checkoutSummary">
        <h3 class="checkout-card-title" id="checkoutSummary">Resumen de la compra</h3>
        <dl class="checkout-rows">
          ${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}
          ${has ? `<div class="checkout-total"><dt>Total</dt><dd>${money(total)}</dd></div>` : ''}
        </dl>
      </section>
      <div class="checkout-actions">
        ${total > 0 ? `<button type="button" class="checkout-main" onclick="tripToExpense()">Apuntar ${money(total)} como gasto</button>` : ''}
        <button type="button" class="checkout-second" onclick="tripNotified = false; closeTrip()">Volver a la lista</button>
        ${has ? `<p class="checkout-note">${noPrice ? `Falta el precio de ${noPrice} producto${noPrice === 1 ? '' : 's'}: el total puede ser mayor.` : 'Tu compra está lista para pasar por caja'}</p>` : ''}
      </div>
    </div>`
}
async function tripToExpense() {
  const total = Math.round(tripTotal() * 100) / 100
  const ids = DATA.members.map((m) => m.id)
  try {
    await api('/expenses', { method: 'POST', body: {
      title: `Compra en ${trip.store}`, total, recurring: false, cycleLabel: '', splitMode: 'percent', visibility: 'all',
      paidBy: DATA.me.id, splits: makeEqualSplits(ids, 'percent', 100),
    } })
    toast(`Gasto apuntado: ${money(total)}, a partes iguales entre la casa. Puedes cambiar el reparto en Gastos.`, 'ok')
    tripNotified = false
    closeTrip()
  } catch (e) { toast(e.message, 'error') }
}

// ---- ¿Dónde sale más barato? (precios de OpenCesta) ----
let pricePlan = null
async function openPricePlan() {
  $('#modalBody').innerHTML = `<div class="basket-card is-loading" aria-label="Calculando precios">${skel('skel-line w60')}${skel('skel-big')}${skel('skel-line w80')}</div>${[1, 2, 3, 4].map(() => `<div class="sug-row">${skel('skel-thumb')}<span class="sug-copy">${skel('skel-line w80')}${skel('skel-line w40')}</span></div>`).join('')}`
  openModal('¿Dónde sale más barato?')
  await loadPricePlan()
}
async function loadPricePlan() {
  try {
    pricePlan = await api('/prices/plan')
    renderPricePlan()
  } catch (e) { $('#modalBody').innerHTML = `<p class="hint">${esc(e.message || 'Hace falta conexión para comparar precios.')}</p>` }
}
const chainLabel = (c) => pricePlan?.chains?.[c]?.label || c
const priceDate = (iso) => iso ? new Date(iso + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }) : ''

function renderPricePlan() {
  const p = pricePlan
  const credit = `<p class="price-credit">Precios de la tienda online${p.capturedAt ? ` del ${esc(priceDate(p.capturedAt))}` : ''}, de <a href="${esc(p.source.url)}" target="_blank" rel="noopener">${esc(p.source.name)}</a> (licencia ${esc(p.source.license)}). En la tienda física pueden variar.</p>`
  if (!p.available) {
    $('#modalBody').innerHTML = `<p class="hint">Todavía no hay precios cargados. Se descargan una vez al día; vuelve a probar en un rato.</p>${credit}`
    return
  }
  if (!p.settings.postalCode) return renderPriceSettings(true)
  const best = p.best
  const single = p.singles[0]
  const saves = best && single && best.chains.length > 1 && best.missing <= single.missing ? single.total - best.total : 0
  const withPrice = p.items.filter((it) => Object.keys(it.offers).length).length
  $('#modalBody').innerHTML = `
    <button type="button" class="price-where" onclick="renderPriceSettings()">📍 ${esc(p.settings.postalCode)} · ${p.settings.chains.map((c) => esc(chainLabel(c))).join(', ')} <span>Cambiar</span></button>
    ${best ? `
      <div class="price-best">
        <p class="price-best-title">${best.chains.length > 1 ? `Lo más barato: ${best.chains.map((c) => esc(chainLabel(c))).join(' + ')}` : `Lo más barato: todo en ${esc(chainLabel(best.chains[0]))}`}</p>
        <p class="price-best-total">${money(best.total)}</p>
        <p class="hint" style="margin:0;">${saves > 0.009 ? `Ahorras ${money(saves)} frente a comprarlo todo en ${esc(chainLabel(single.chains[0]))}.` : 'Ir a más de un súper no compensa con esta lista.'}${best.missing ? ` ${best.missing} producto${best.missing === 1 ? '' : 's'} sin precio.` : ''}</p>
        <button type="button" class="btn-dark" onclick="applyPricePlan()">Ordenar mi lista por supermercado</button>
      </div>` : ''}
    <p class="section-label" style="padding:0;">Comprándolo todo en un solo sitio</p>
    <div class="price-singles">${p.singles.map((s) => `<p><span>${esc(chainLabel(s.chains[0]))}</span><strong>${money(s.total)}</strong>${s.missing ? `<em>${s.missing} sin precio</em>` : ''}</p>`).join('')}</div>
    <p class="section-label" style="padding:0;">Producto por producto <span class="meta-text">(${withPrice} de ${p.items.length} con precio)</span></p>
    <p class="hint" style="margin:0 0 0.4rem;">Toca un producto para elegir el que compráis de verdad; se recuerda para la próxima vez.</p>
    ${p.items.map((it) => {
      const where = best?.assignment?.[it.id]
      return `
        <div class="price-item">
          <p class="price-item-name">${esc(it.name)}${qtyLabel(it.qty, it.unit) ? ` <span class="meta-text">${esc(qtyLabel(it.qty, it.unit))}</span>` : ''}</p>
          ${p.settings.chains.map((c) => {
            const o = it.offers[c]
            return `<button type="button" class="price-offer ${where === c ? 'is-best' : ''}" onclick="openPriceOptions('${it.id}', '${c}')">
              <span class="price-chain">${esc(chainLabel(c))}</span>
              <span class="price-product">${o ? `${esc(o.name)}${o.picked ? ' ✓' : ''}` : 'Sin precio · elegir'}</span>
              <span class="price-cost">${o ? money(o.cost) : '—'}</span>
            </button>`
          }).join('')}
        </div>`
    }).join('')}
    ${credit}
  `
}

function renderPriceSettings(first = false) {
  const p = pricePlan
  $('#modalBody').innerHTML = `
    <p class="hint" style="margin:0 0 0.7rem;">${first ? 'Para comparar, dinos tu código postal: Mercadona cambia precios según la zona.' : 'Dónde compráis y vuestro código postal.'}</p>
    <label class="field"><span>Código postal</span><input id="pricePostal" type="text" inputmode="numeric" maxlength="5" value="${esc(p.settings.postalCode)}" placeholder="28001" /></label>
    <p class="field-label">¿En qué supermercados podéis comprar?</p>
    ${Object.entries(p.chains).map(([c, info]) => `<label class="check-field" style="min-height:2.4rem;"><input type="checkbox" class="price-chain-check" value="${c}" ${first || p.settings.chains.includes(c) ? 'checked' : ''} /> <span>${esc(info.label)}${c === 'ahorramas' ? ' <span class="meta-text">(solo Madrid y alrededores)</span>' : ''}</span></label>`).join('')}
    <div class="sheet-actions"><button type="button" class="btn-dark" onclick="savePriceSettings()">Comparar precios</button></div>
  `
}
async function savePriceSettings() {
  const postalCode = $('#pricePostal').value.trim()
  const chains = [...document.querySelectorAll('.price-chain-check:checked')].map((x) => x.value)
  try {
    await api('/prices/settings', { method: 'PUT', body: { postalCode, chains } })
    await loadPricePlan()
  } catch (e) { toast(e.message, 'error') }
}

async function openPriceOptions(itemId, chain, query = '') {
  const it = pricePlan.items.find((x) => x.id === itemId)
  if (!it) return
  try {
    const { items } = await api(`/prices/options?item=${encodeURIComponent(itemId)}&chain=${encodeURIComponent(chain)}${query ? `&q=${encodeURIComponent(query)}` : ''}`)
    $('#modalBody').innerHTML = `
      <p class="hint" style="margin:0 0 0.6rem;">¿Qué «${esc(it.name)}» compráis en ${esc(chainLabel(chain))}? Se recordará para la próxima vez.</p>
      <form class="quick-form" onsubmit="event.preventDefault(); openPriceOptions('${itemId}', '${chain}', this.q.value)">
        <input name="q" type="text" class="quick-input" value="${esc(query || it.name)}" aria-label="Buscar producto" />
        <button type="submit" class="btn-primary">Buscar</button>
      </form>
      <div class="price-options">
        ${items.map((o) => `<button type="button" class="price-option" onclick="pickPrice('${itemId}', '${chain}', '${esc(o.sku)}')">
          ${o.thumb ? `<img src="${esc(o.thumb)}" alt="" loading="lazy" width="44" height="44" />` : '<span class="price-noimg" aria-hidden="true">🛒</span>'}
          <span class="price-product">${esc(o.name)}${o.refPrice && o.refFormat ? `<span class="meta-text"> · ${money(o.refPrice)}/${esc(o.refFormat)}</span>` : ''}</span>
          <span class="price-cost">${money(o.price)}</span>
        </button>`).join('') || '<p class="hint">No encontramos nada parecido. Prueba con otra palabra.</p>'}
      </div>
      <div class="sheet-actions">
        <button type="button" class="btn-ghost" onclick="pickPrice('${itemId}', '${chain}', '-')">No lo compro en ${esc(chainLabel(chain))}</button>
        <button type="button" class="btn-ghost" onclick="pickPrice('${itemId}', '${chain}', '')">Que lo elija la app</button>
        <button type="button" class="btn-ghost" onclick="renderPricePlan()">Volver</button>
      </div>`
  } catch (e) { toast(e.message, 'error') }
}
async function pickPrice(itemId, chain, sku) {
  const it = pricePlan.items.find((x) => x.id === itemId)
  try {
    await api('/prices/pick', { method: 'PUT', body: { name: it.name, chain, sku } })
    await loadPricePlan()
    shopPrices = pricePlan
  } catch (e) { toast(e.message, 'error') }
}
async function applyPricePlan() {
  const best = pricePlan?.best
  if (!best) return
  try {
    const r = await api('/prices/apply', { method: 'POST', body: { assignment: best.assignment } })
    closeModal()
    shopView = 'store'
    try { localStorage.setItem('notehome.shopView', 'store') } catch { /* sin almacenamiento */ }
    await loadData()
    toast(`Lista ordenada por supermercado (${r.count} producto${r.count === 1 ? '' : 's'}).`, 'ok')
  } catch (e) { toast(e.message, 'error') }
}

// Selector de arriba de Compra: la lista de casa o el catálogo de las tiendas.
function shopModeSeg(mode) {
  return `<div class="seg-control shop-seg" role="group" aria-label="Qué ver">
    <button type="button" class="seg-btn ${mode === 'list' ? 'is-active' : ''}" aria-pressed="${mode === 'list'}" onclick="setShopMode('list')">Mi lista</button>
    <button type="button" class="seg-btn ${mode === 'explore' ? 'is-active' : ''}" aria-pressed="${mode === 'explore'}" onclick="setShopMode('explore')">Tiendas</button>
  </div>`
}
// Cabecera de las pantallas secundarias de Compras (Menú).
function shopSubHead(title) {
  return `<div class="list-head"><button type="button" class="icon-round" onclick="setShopMode('list')" aria-label="Volver a la lista">‹</button><h2 class="list-title" id="shoppingTitle">${esc(title)}</h2><span></span></div>`
}

function renderShopping() {
  if (shopMode === 'explore') {
    if (!explore.items.length && !explore.loading) setTimeout(() => loadExplore(), 0)
    return `<section class="panel shop shop-explore" aria-labelledby="shoppingTitle"><h2 class="vh" id="shoppingTitle">Tiendas</h2>${shopModeSeg('explore')}${renderExploreShop()}</section>`
  }
  if (shopMode === 'menu' && isFull()) {
    return `<section class="panel shop" aria-labelledby="shoppingTitle">${shopSubHead('Menú semanal')}${renderMenu()}</section>`
  }
  const pending = filterByStore(DATA.shopping.filter((i) => i.status === 'pending'))
  const bought = DATA.shopping.filter((i) => i.status === 'bought')
  let groups
  if (shopView === 'store') {
    groups = [...knownStores(), ''].map((s) => ({ title: s || 'Sin tienda', items: pending.filter((i) => (s ? itemStores(i)[0] === s : !itemStores(i).length)) }))
  } else {
    const cats = DATA.categories?.shop || []
    const known = new Set(cats.map((c) => c.slug))
    groups = cats.map((c) => ({ title: `${c.emoji || '📦'}  ${c.label}`, items: pending.filter((i) => (known.has(i.category) ? i.category === c.slug : c.slug === 'otros')) }))
  }
  groups = groups.filter((g) => g.items.length)
  groups.forEach((g) => g.items.sort((a, b) => (b.priority - a.priority) || a.name.localeCompare(b.name, 'es')))
  if (pending.length) setTimeout(() => refreshShopPrices(), 0)
  setTimeout(bindShopSwipes, 0)
  const estimate = shopPrices?.available && shopPrices.best ? shopPrices.best.total : 0
  return `
    <section class="panel shop shop-clean" aria-labelledby="shoppingTitle">
      <h2 class="vh" id="shoppingTitle">Compra</h2>
      ${shopModeSeg('list')}
      <div class="list-head">
        <div class="list-head-copy">
          <button type="button" class="list-summary" onclick="${pending.length ? 'openPricePlan()' : ''}" ${pending.length ? '' : 'disabled'}>
            ${pending.length ? `<span class="list-summary-main"><b>${pending.length}</b> por comprar${estimate ? ` · unos <b>${money(estimate)}</b>` : shopPricesLoading ? ` · ${skel('skel-chip')}` : ''}</span><span class="list-summary-link">¿Dónde sale más barato?</span>` : 'No falta nada'}
          </button>
        </div>
        <button type="button" class="icon-round" onclick="openShopMenu()" aria-label="Más opciones de la lista">${ic('more')}</button>
      </div>
      ${pending.length ? `<button type="button" class="go-shop" onclick="openTrip()">${ic('bag', 22)} Ir de compras</button>` : ''}
      ${storeFilter !== 'all' ? `<p class="list-filter">Solo ${storeFilter === '__none' ? 'sin tienda' : esc(storeFilter)} <button type="button" class="link-btn" onclick="setStoreFilter('all')">Ver todo</button></p>` : ''}
      ${groups.length ? groups.map((g) => `
        <p class="list-group-title"><span>${esc(g.title)}</span><span>${g.items.length}</span></p>
        <div class="list-group">${g.items.map(shopRow).join('')}</div>`).join('')
        : '<div class="list-empty"><b>No falta nada</b>Escribe abajo lo que se vaya acabando y aparecerá aquí para todos.</div>'}
      ${bought.length ? `
        <div class="list-done-head">
          <button type="button" class="list-done-toggle" onclick="showBought = !showBought; renderView()" aria-expanded="${showBought}">${showBought ? '▾' : '▸'} Comprado (${bought.length})</button>
          <button type="button" class="link-btn" onclick="clearBought()">Vaciar</button>
        </div>
        ${showBought ? `<div class="list-group is-done">${bought.map(shopRow).join('')}</div>` : ''}` : ''}
      <div class="composer" id="shopComposer">
        <div id="shopSuggest"></div>
        <div id="shopPreview">${shopPreviewHtml()}</div>
        <form class="composer-bar" onsubmit="addFromBar(event)" autocomplete="off">
          <input id="quickShopInput" type="text" autocomplete="off" enterkeyhint="done" value="${esc(shopText)}" oninput="shopTextChanged(this.value)" onfocus="scheduleSuggest()" onblur="setTimeout(hideComposerExtras, 180)" placeholder="Añadir a la lista…" aria-label="Añadir a la lista (puedes escribir varios separados por comas)" />
          <button id="shopAddBtn" type="submit" class="composer-add" aria-label="Añadir" ${parseShopText(shopText).length ? '' : 'disabled'}>+</button>
        </form>
      </div>
    </section>
  `
}
let showBought = false

// Menú «⋯»: todo lo que no hace falta ver siempre.
function openShopMenu() {
  const stores = knownStores()
  $('#modalBody').innerHTML = `
    <div class="seg-control" style="margin-bottom:0.6rem;">
      <button type="button" class="seg-btn ${shopView === 'aisle' ? 'is-active' : ''}" onclick="setShopView('aisle'); openShopMenu()">Por pasillo</button>
      <button type="button" class="seg-btn ${shopView === 'store' ? 'is-active' : ''}" onclick="setShopView('store'); openShopMenu()">Por tienda</button>
    </div>
    ${stores.length ? `
      <p class="field-label">Ver solo una tienda</p>
      <div class="chip-row is-wrap" style="margin-bottom:0.5rem;">
        ${[['all', 'Todas'], ...stores.map((x) => [x, x]), ['__none', 'Sin tienda']].map(([k, v], idx) => `<button type="button" class="chip-filter ${storeFilter === k ? 'is-active' : ''}" aria-pressed="${storeFilter === k}" onclick="setStoreFilter(${k === 'all' || k === '__none' ? `'${k}'` : `knownStores()[${idx - 1}]`}); closeModal()">${esc(v)}</button>`).join('')}
      </div>` : ''}
    <div class="menu-list">
      <button type="button" class="menu-row" onclick="closeModal(); openPricePlan()"><span>${ic('euro')}</span>¿Dónde sale más barato?</button>
      <button type="button" class="menu-row" onclick="closeModal(); setShopMode('menu')"><span>${ic('utensils')}</span>Menú semanal${isFull() ? '' : ' <small class="menu-lock">Plan Completo</small>'}</button>
      <button type="button" class="menu-row" onclick="closeModal(); shareShoppingWhatsApp()"><span>${ic('share')}</span>Enviar la lista por WhatsApp</button>
    </div>`
  openModal('Opciones de la lista')
}

// Deslizar una fila: a la derecha al carro, a la izquierda se quita (con deshacer).
function bindShopSwipes() {
  document.querySelectorAll('.srow-wrap').forEach((wrap) => {
    const row = wrap.querySelector('.srow')
    if (!row || row.dataset.bound) return
    row.dataset.bound = '1'
    let x0 = null
    let dx = 0
    row.addEventListener('pointerdown', (e) => { if (e.target.closest('.srow-check')) return; x0 = e.clientX; dx = 0; row.classList.add('is-dragging') })
    row.addEventListener('pointermove', (e) => {
      if (x0 === null) return
      dx = e.clientX - x0
      if (Math.abs(dx) > 10) { row.setPointerCapture(e.pointerId); row.style.transform = `translateX(${dx}px)` }
    })
    const end = () => {
      if (x0 === null) return
      x0 = null
      row.classList.remove('is-dragging')
      row.style.transform = ''
      const id = wrap.dataset.id
      const bought = wrap.dataset.bought === '1'
      if (dx > 90) bought ? undoShopping(id) : toggleShopping(id)
      else if (dx < -90) quickRemoveShopping(id)
      else if (Math.abs(dx) > 10) row.addEventListener('click', (ev) => ev.stopPropagation(), { capture: true, once: true })
    }
    row.addEventListener('pointerup', end)
    row.addEventListener('pointercancel', end)
  })
}
async function quickRemoveShopping(id) {
  const item = DATA.shopping.find((x) => x.id === id)
  if (!item) return
  try {
    await api('/shopping/' + id, { method: 'DELETE' })
    await loadData()
    toast(`«${item.name}» quitado`, 'ok', {
      label: 'Deshacer',
      run: async () => {
        try {
          await api('/shopping/bulk', { method: 'POST', body: { items: [{ name: item.name, qty: item.qty, unit: item.unit, category: item.category, stores: itemStores(item) }] } })
          await loadData()
        } catch (e) { toast(e.message, 'error') }
      },
    })
  } catch (e) { toast(e.message, 'error') }
}

// Los − y + cambian al momento en pantalla; el servidor se actualiza un poco
// después para no enviar una petición por cada toque.
const qtyTimers = {}
function shopStep(id, dir) {
  const item = DATA.shopping.find((x) => x.id === id)
  if (!item) return
  const step = qtyStep(item.unit)
  item.qty = Math.max(step, Math.round((Number(item.qty) + step * dir) * 100) / 100)
  renderView()
  clearTimeout(qtyTimers[id])
  qtyTimers[id] = setTimeout(() => {
    api('/shopping/' + id, { method: 'PATCH', body: { qty: item.qty } }).catch((err) => { toast(err.message, 'error'); loadData() })
  }, 500)
}

async function toggleShopping(id) {
  const item = DATA.shopping.find((x) => x.id === id)
  try {
    await api('/shopping/' + id + '/buy', { method: 'POST' })
    await loadData()
    toast(`«${item ? item.name : 'Producto'}» al carro`, 'ok', { label: 'Deshacer', run: () => undoShopping(id) })
  } catch (err) { toast(err.message, 'error') }
}
async function undoShopping(id) {
  try { await api('/shopping/' + id + '/undo', { method: 'POST' }); await loadData() } catch (err) { toast(err.message, 'error') }
}
async function clearBought() {
  const n = DATA.shopping.filter((i) => i.status === 'bought').length
  if (!(await askConfirm(`¿Quitar ${n} producto(s) del carro?`, '', { okLabel: 'Sí, seguir' }))) return
  try {
    await api('/shopping/clear-bought', { method: 'POST' })
    await loadData()
    toast('Carro vaciado.', 'ok')
  } catch (err) { toast(err.message, 'error') }
}

// ---- hoja del producto ----
let itemDraft = null
function openItemSheet(id) {
  const item = DATA.shopping.find((x) => x.id === id)
  if (!item) return
  itemDraft = {
    id, name: item.name, qty: Number(item.qty) || 1, unit: item.unit || 'ud', category: item.category,
    stores: [...itemStores(item)], priority: Boolean(item.priority), note: item.note || '', canRemove: canRemoveItem(item),
  }
  renderItemSheet()
  openModal('Producto')
}
// Alias para enlaces antiguos (avisos con «Editar»).
const openEditShopping = openItemSheet

function itemDraftFromForm() {
  if (!itemDraft || !document.getElementById('editItemName')) return
  itemDraft.name = $('#editItemName').value
  itemDraft.note = $('#editItemNote').value
}
function itemDraftSet(key, value) {
  itemDraftFromForm()
  if (key === 'unit') {
    itemDraft.qty = value === 'g' || value === 'ml' ? 500 : 1
    itemDraft.unit = value
  } else if (key === 'step') {
    const step = qtyStep(itemDraft.unit)
    itemDraft.qty = Math.max(step, Math.round((itemDraft.qty + step * value) * 100) / 100)
  } else if (key === 'store') {
    itemDraft.stores = itemDraft.stores.includes(value) ? itemDraft.stores.filter((s) => s !== value) : [...itemDraft.stores, value]
  } else {
    itemDraft[key] = value
  }
  renderItemSheet()
}
function addItemStore() {
  const value = ($('#newItemStore')?.value || '').trim().replace(/\s+/g, ' ')
  if (!value) return
  itemDraftFromForm()
  if (!itemDraft.stores.includes(value)) itemDraft.stores.push(value)
  renderItemSheet()
}

function renderItemSheet() {
  const d = itemDraft
  const stores = [...new Set([...knownStores(), ...d.stores])]
  const units = ['ud', 'kg', 'g', 'L', 'paquete', 'lata', 'botella']
  if (!units.includes(d.unit)) units.push(d.unit)
  $('#modalBody').innerHTML = `
    <label class="field"><span>Producto</span><input id="editItemName" type="text" maxlength="90" value="${esc(d.name)}" /></label>

    <p class="field-label">Cantidad</p>
    <div class="qty-edit">
      <span class="qty-stepper is-big" role="group" aria-label="Cantidad">
        <button type="button" onclick="itemDraftSet('step', -1)" aria-label="Menos">−</button>
        <span>${esc(fmtQty(d.qty, d.unit))}</span>
        <button type="button" onclick="itemDraftSet('step', 1)" aria-label="Más">+</button>
      </span>
      <div class="chip-row is-wrap">${units.map((u) => `<button type="button" class="chip-filter ${d.unit === u ? 'is-active' : ''}" aria-pressed="${d.unit === u}" onclick="itemDraftSet('unit', '${u}')">${u}</button>`).join('')}</div>
    </div>

    <p class="field-label">Categoría</p>
    ${categoryGrid(d.category, (slug) => `itemDraftSet('category', '${slug}')`)}

    <p class="field-label">Dónde comprarlo</p>
    <div class="chip-row is-wrap">
      ${stores.map((s, i) => `<button type="button" class="chip-filter ${d.stores.includes(s) ? 'is-active' : ''}" aria-pressed="${d.stores.includes(s)}" onclick="itemDraftSet('store', itemSheetStores()[${i}])">${esc(s)}</button>`).join('')}
    </div>
    <div class="quick-form" style="margin-top:0.5rem;">
      <input id="newItemStore" class="quick-input" type="text" maxlength="60" placeholder="Otra tienda…" onkeydown="if (event.key === 'Enter') { event.preventDefault(); addItemStore() }" />
      <button type="button" class="btn-primary" onclick="addItemStore()">＋</button>
    </div>

    <div class="toggle-line">
      <span>⚡ Urgente</span>
      <button type="button" class="switch ${d.priority ? 'is-on' : ''}" role="switch" aria-checked="${d.priority}" aria-label="Urgente" onclick="itemDraftSet('priority', ${!d.priority})"></button>
    </div>
    <label class="field" style="margin-top:0.7rem;"><span>Nota (opcional)</span><input id="editItemNote" type="text" maxlength="160" value="${esc(d.note)}" placeholder="Ej. la marca de siempre" /></label>

    <div class="sheet-actions">
      <button type="button" class="btn-dark" onclick="saveItemSheet()">Guardar</button>
      ${d.canRemove ? `<button type="button" class="btn-ghost" style="color:var(--rose);" onclick="removeShopping('${d.id}')">Quitar de la lista</button>` : ''}
    </div>
  `
}
function itemSheetStores() { return [...new Set([...knownStores(), ...itemDraft.stores])] }

async function saveItemSheet() {
  itemDraftFromForm()
  const d = itemDraft
  if (!d.name.trim()) return toast('Escribe el nombre del producto.', 'error')
  try {
    await api('/shopping/' + d.id, {
      method: 'PATCH',
      body: { name: d.name.trim(), qty: d.qty, unit: d.unit, category: d.category, stores: d.stores, note: d.note.trim(), priority: d.priority },
    })
    closeModal()
    await loadData()
    toast('Guardado. La próxima vez se rellenará igual.', 'ok')
  } catch (err) { toast(err.message, 'error') }
}

async function removeShopping(id) {
  const item = DATA.shopping.find((x) => x.id === id)
  if (!(await askConfirm(`¿Quitar «${item ? item.name : 'este producto'}» de la lista?`, '', { okLabel: 'Sí, seguir' }))) return
  try {
    await api('/shopping/' + id, { method: 'DELETE' })
    closeModal()
    await loadData()
  } catch (err) { toast(err.message, 'error') }
}

// =========================================================
// 6. VISTA TAREAS
// =========================================================
function shortDate(value) {
  if (!value) return ''
  if (DATA && value === DATA.today) return 'hoy'
  const today = DATA && DATA.today ? DATA.today : ''
  if (today) {
    const diff = Math.round((new Date(value + 'T12:00:00') - new Date(today + 'T12:00:00')) / 86400000)
    if (diff === 1) return 'mañana'
    if (diff === -1) return 'ayer'
  }
  return new Date(value + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
}

// ---- Inicio: lo que toca hoy ----
function renderHomeToday() {
  const pending = DATA.shopping.filter((i) => i.status === 'pending')
  if (pending.length) setTimeout(() => refreshShopPrices(), 0)
  const estimate = shopPrices?.available && shopPrices.best ? shopPrices.best.total : 0
  const mineDue = DATA.tasks
    .filter((t) => !t.isDone && (t.state === 'overdue' || t.state === 'today') && (!t.assignedTo || t.assignedTo === DATA.me.id))
    .sort((a, b) => (b.state === 'overdue') - (a.state === 'overdue'))
  const urgent = pending.filter((i) => i.priority)
  const mine = (DATA.balance || []).filter((d) => d.from === DATA.me.id || d.to === DATA.me.id)
  const net = mine.reduce((sum, d) => sum + (d.to === DATA.me.id ? d.amount : -d.amount), 0)
  const toPay = mine.filter((d) => d.from === DATA.me.id)
  const todayEvents = eventsOn(DATA.today)
  const shown = mineDue.slice(0, 4)
  const stat = (tab, num, cap) => `
    <button type="button" class="stat" onclick="switchTab('${tab}')">
      <span class="stat-num">${num}</span>
      <span class="stat-cap">${cap}</span>
    </button>`
  const rows = [
    ...todayEvents.map((e) => `
      <button type="button" class="today-row today-link" onclick="agendaPick(DATA.today); switchTab('agenda')">
        <span class="today-ico">${ic('calendar')}</span>
        <span class="today-copy"><span class="today-title">${esc(e.title)}</span><span class="today-meta">${e.time ? esc(e.time) : 'Todo el día'}${e.memberIds && e.memberIds.length ? ` · ${esc(eventFor(e))}` : ''}</span></span>
      </button>`),
    ...shown.map((t) => `
      <div class="today-row">
        <button onclick="handleTaskTap('${t.id}')" class="today-check" aria-label="Completar ${esc(t.title)}"></button>
        <span class="today-copy">
          <span class="today-title">${esc(t.title)}</span>
          <span class="today-meta">${taskMeta(t)}</span>
        </span>
      </div>`),
    ...urgent.map((i) => `
      <div class="today-row">
        <button onclick="toggleShopping('${i.id}')" class="today-check is-round" aria-label="Marcar ${esc(i.name)} como comprado"></button>
        <button type="button" class="today-copy today-open" onclick="switchTab('compras')">
          <span class="today-title">${esc(i.name)}</span>
          <span class="today-meta">Urgente · en la lista de la compra</span>
        </button>
        <span class="tag tag--urgent">Urgente</span>
      </div>`),
    ...toPay.map((d) => `
      <div class="today-row">
        <span class="today-ico">${ic('euro')}</span>
        <span class="today-copy"><span class="today-title">Te toca pagar a ${esc(nameOf(d.to))}</span><span class="today-meta">${money(d.amount)}</span></span>
        <button type="button" class="btn-settle is-pay" onclick="openSettle('${d.from}', '${d.to}')">Pagar</button>
      </div>`),
  ].join('')
  const upcoming = []
  for (let n = 1; n <= 30 && upcoming.length < 3; n++) {
    const day = plusDays(DATA.today, n)
    eventsOn(day).forEach((e) => { if (upcoming.length < 3) upcoming.push({ e, day }) })
  }
  return `
    <div class="stats">
      ${stat('compras', pending.length, `por comprar${estimate ? ` · unos ${money(estimate)}` : ''}`)}
      ${stat('tareas', mineDue.length, mineDue.length === 1 ? 'tarea tuya hoy' : 'tareas tuyas hoy')}
      ${stat('gastos', net > 0.004 ? '+' + money(net) : net < -0.004 ? money(-net) : '0 €', net > 0.004 ? 'te deben' : net < -0.004 ? 'debes' : 'estás en paz')}
    </div>
    <h2 class="home-title">Esto es lo que toca hoy</h2>
    ${rows ? `<div class="today-list">${rows}</div>` : '<div class="home-empty"><b>Todo al día</b>No hay nada pendiente para hoy. Si surge algo, pulsa Añadir.</div>'}
    ${mineDue.length > shown.length ? `<button onclick="switchTab('tareas')" class="today-more">Ver las ${mineDue.length} tareas de hoy</button>` : ''}
    ${upcoming.length ? `
      <div class="home-head"><h2 class="home-title">Próximos días</h2><button type="button" class="link-btn" onclick="switchTab('agenda')">Agenda</button></div>
      <div class="today-list">${upcoming.map(({ e, day }) => `
        <button type="button" class="today-row today-link" onclick="agendaPick('${day}'); switchTab('agenda')">
          <span class="today-ico">${ic('calendar')}</span>
          <span class="today-copy"><span class="today-title">${esc(e.title)}</span><span class="today-meta">${esc(shortDate(day))}${e.time ? ' · ' + esc(e.time) : ''}</span></span>
        </button>`).join('')}</div>` : ''}
  `
}

// Línea corta de detalles de una tarea (sustituye a la fila de etiquetas).
function taskMeta(t) {
  const parts = []
  if (t.multiPerDay) parts.push(`🔁 Hoy ${Number(t.completionsToday) || 0} ${Number(t.completionsToday) === 1 ? 'vez' : 'veces'}`)
  else if (!t.isDone && t.dueDate && t.state === 'overdue') parts.push(`<span class="meta-late">Atrasada · ${esc(shortDate(t.dueDate))}</span>`)
  else if (!t.isDone && t.dueDate && t.state === 'upcoming') parts.push(esc(shortDate(t.dueDate)))
  if (t.recurrence !== 'none') parts.push(esc(REC_LABEL[t.recurrence] || t.recurrence) + (t.recurrence === 'weekly' && Number.isInteger(t.weekday) && t.weekday >= 0 ? ' (' + WEEKDAYS[t.weekday].toLowerCase() + ')' : ''))
  if (t.remindAt && !t.isDone) parts.push(`<span class="meta-remind">${ic('clock', 14)} ${esc(t.remindAt)}</span>`)
  const who = t.assignedTo === DATA.me.id ? 'Tú' : esc((memberById(t.assignedTo) || {}).name || 'Asignada')
  if (t.assignedTo && Array.isArray(t.rotation) && t.rotation.length > 1) parts.push(`🔁 Turno de ${t.assignedTo === DATA.me.id ? 'ti' : who}`)
  else if (t.assignedTo) parts.push('👤 ' + who)
  if (t.visibility === 'selected') parts.push('🔒 Privada')
  if (t.isDone) {
    const who = memberById(t.completedBy)
    if (who) parts.push(`Hecha por ${esc(who.name)} · ${relTime(t.completedAt)}`)
  }
  return parts.join(' · ')
}

let taskFilter = 'all'
function setTaskFilter(value) { taskFilter = value; renderView() }

// Reparto justo: quién ha hecho más esta semana (tareas completadas y compras).
function weekPointsHtml() {
  const stats = (DATA.stats || []).filter((st) => st.total > 0)
  if (!stats.length) return ''
  const max = Math.max(...stats.map((st) => st.total))
  return `
    <div class="week-points" aria-label="Lo que ha hecho cada uno esta semana">
      <p class="week-points-title">Esta semana</p>
      ${stats.slice(0, 6).map((st, i) => {
        const m = memberById(st.memberId)
        return `<div class="point-row">${avatar(m, 26)}<span class="point-name">${esc(m ? m.name : '?')}</span>
          <span class="point-bar"><i style="width:${Math.round((st.total / max) * 100)}%"></i></span>
          <span class="point-num" title="${st.tasks} tareas y ${st.purchases} compras">${st.total}</span></div>`
      }).join('')}
    </div>`
}

function renderTasks() {
  const mineCount = DATA.tasks.filter((t) => !t.isDone && t.assignedTo === DATA.me.id).length
  const tasks = taskFilter === 'mine' ? DATA.tasks.filter((t) => t.assignedTo === DATA.me.id) : DATA.tasks
  const pending = tasks.filter((t) => !t.isDone)
  const groups = [
    { label: 'Atrasadas', items: pending.filter((t) => t.state === 'overdue'), late: true },
    // Las que se repiten varias veces al día (pañal, agua…) van primero.
    { label: 'Hoy', items: pending.filter((t) => t.state === 'today').sort((a, b) => (b.multiPerDay ? 1 : 0) - (a.multiPerDay ? 1 : 0)) },
    { label: 'Próximas', items: pending.filter((t) => t.state === 'upcoming') },
    { label: 'Hechas', items: tasks.filter((t) => t.isDone) },
  ].filter((g) => g.items.length)
  return `
    <section class="panel" aria-labelledby="tasksTitle">
      <div class="panel-head">
        <h2 class="vh" id="tasksTitle">Tareas</h2>
        <div class="filter-chips" role="group" aria-label="Filtrar tareas">
          <button onclick="setTaskFilter('all')" class="chip-filter ${taskFilter === 'all' ? 'is-active' : ''}" aria-pressed="${taskFilter === 'all'}">De toda la casa</button>
          <button onclick="setTaskFilter('mine')" class="chip-filter ${taskFilter === 'mine' ? 'is-active' : ''}" aria-pressed="${taskFilter === 'mine'}">Mías${mineCount ? ` (${mineCount})` : ''}</button>
        </div>
      </div>
      ${pending.length === 0 ? `<p class="empty">${taskFilter === 'mine' ? 'No tienes tareas asignadas pendientes 👏' : 'No hay tareas pendientes 👏'}</p>` : ''}
      ${groups.map((g) => `
        <p class="section-label ${g.late ? 'is-late' : ''}">${g.label} · ${g.items.length}</p>
        ${g.items.map((t) => taskRow(t)).join('')}
      `).join('')}
      ${weekPointsHtml()}
    </section>
  `
}

function taskRow(t) {
  return `
    <div class="task-row">
      <button onclick="handleTaskTap('${t.id}')" class="task-main" aria-label="${t.isDone ? 'Reabrir' : 'Completar'} ${esc(t.title)}">
        <span class="task-check ${t.isDone ? 'is-done' : ''}" aria-hidden="true">${t.isDone ? '✓' : ''}</span>
        <span class="task-copy">
          <span class="task-name ${t.isDone ? 'is-done' : ''}">${esc(t.title)}</span>
          ${t.lastNote ? `<span class="task-last-note">📝 ${esc(t.lastNote)}</span>` : ''}
          <span class="task-meta-line">${taskMeta(t)}</span>
        </span>
      </button>
      ${t.canManage ? `<button onclick="event.stopPropagation(); openEditTask('${t.id}')" class="task-edit" aria-label="Editar ${esc(t.title)}">✎</button>` : ''}
    </div>
  `
}

async function handleTaskTap(id) {
  const t = DATA.tasks.find((x) => x.id === id)
  if (!t) return
  if (t.isDone) {
    if (DATA.me.role !== 'admin' && t.completedBy !== DATA.me.id) {
      return toast('Solo quien la completó puede reabrirla.', 'error')
    }
    if (!(await askConfirm(`¿Marcar «${t.title}» como pendiente otra vez?`, '', { okLabel: 'Sí, seguir' }))) return
    return undoTask(id)
  }
  if (t.allowNotes) return openCompletionModal(id)
  return completeTaskNow(id, '')
}

async function completeTaskNow(id, note) {
  const t = DATA.tasks.find((x) => x.id === id)
  try {
    await api('/tasks/' + id + '/complete', { method: 'POST', body: { note: note || '' } })
    await loadData()
    toast(`«${t ? t.title : 'Tarea'}» hecha`, 'ok', { label: 'Deshacer', run: () => undoTask(id) })
  } catch (err) { toast(err.message, 'error') }
}

function openCompletionModal(id) {
  const t = DATA.tasks.find((x) => x.id === id)
  if (!t) return
  completionTaskId = id
  const options = Array.isArray(t.noteOptions) && t.noteOptions.length ? t.noteOptions : []
  $('#modalBody').innerHTML = `
    <form id="completionForm" onsubmit="event.preventDefault(); submitCompletion(false)">
      <p class="hint" style="margin-bottom:0.65rem;">¿Quieres anotar algo de «${esc(t.title)}»?</p>
      ${options.length ? `
        <div class="note-quick">
          ${options.map((label, oi) => `<button type="button" onclick="setCompletionNote(${oi})">${esc(label)}</button>`).join('')}
        </div>
      ` : ''}
      <label class="field">
        <span>Nota</span>
        <textarea id="completionNote" rows="2" placeholder="Ej. mojado, sucio, observaciones…"></textarea>
      </label>
      <div class="form-actions">
        <button type="submit" class="btn-dark">Guardar y completar</button>
        <button type="button" class="btn-ghost" onclick="submitCompletion(true)">Completar sin nota</button>
      </div>
    </form>
  `
  openModal('Anotación')
}

// Se pasa el índice y no el texto: meter texto de usuario dentro de un
// onclick rompe el botón con una comilla y permite inyectar código.
function setCompletionNote(index) {
  const t = DATA.tasks.find((x) => x.id === completionTaskId)
  const text = t && Array.isArray(t.noteOptions) ? t.noteOptions[index] : ''
  const field = $('#completionNote')
  if (field && text) field.value = text
}

async function submitCompletion(skip) {
  const id = completionTaskId
  if (!id) return
  const note = skip ? '' : ($('#completionNote')?.value || '').trim()
  completionTaskId = null
  closeModal()
  await completeTaskNow(id, note)
}

async function toggleTask(id) {
  try { await api('/tasks/' + id + '/complete', { method: 'POST' }); await loadData() } catch (err) { toast(err.message, 'error') }
}
async function undoTask(id) {
  try { await api('/tasks/' + id + '/undo', { method: 'POST' }); await loadData() } catch (err) { toast(err.message, 'error') }
}

// =========================================================
// 7. VISTA GASTOS
// =========================================================
// Cada gasto dice quién lo pagó; cada participante le debe su parte hasta
// marcarla como pagada. El servidor compensa las deudas por parejas
// (DATA.balance) y «Saldar» marca de golpe las partes de esa pareja.
function euroFor(exp, split) { return exp.splitMode === 'percent' ? (exp.total * split.value) / 100 : split.value }
const nameOf = (id) => (id === DATA.me.id ? 'tú' : memberById(id)?.name || 'Alguien')
let showAllDebts = false
let openExpenses = new Set()

function renderExpenses() {
  const list = DATA.expenses
  const balance = DATA.balance || []
  const mine = balance.filter((d) => d.from === DATA.me.id || d.to === DATA.me.id)
  const others = balance.filter((d) => d.from !== DATA.me.id && d.to !== DATA.me.id)
  const net = mine.reduce((sum, d) => sum + (d.to === DATA.me.id ? d.amount : -d.amount), 0)
  const noPayer = list.filter((e) => !e.paidBy && !e.allPaid)
  const moves = (DATA.activity || []).filter((a) => ['expense_settled', 'expense_paid', 'expense_created', 'expense_cycle'].includes(a.type)).slice(0, 8)

  const debtRow = (d) => {
    const involved = d.from === DATA.me.id || d.to === DATA.me.id
    const owesMe = d.to === DATA.me.id
    const other = d.from === DATA.me.id ? d.to : d.from
    const label = !involved
      ? `${esc(nameOf(d.from))} debe a ${esc(nameOf(d.to))}`
      : owesMe ? `${esc(nameOf(other))} te debe` : `Debes a ${esc(nameOf(other))}`
    return `
      <div class="debt-row">
        ${avatar(memberById(involved ? other : d.from), 38)}
        <div class="debt-copy"><b>${label}</b><span class="${!involved ? '' : owesMe ? 'amt-plus' : 'amt-minus'}">${money(d.amount)}</span></div>
        <button type="button" class="btn-settle ${involved && !owesMe ? 'is-pay' : ''}" onclick="openSettle('${d.from}', '${d.to}')">${involved && !owesMe ? 'Ya le pagué' : 'Saldar'}</button>
      </div>`
  }

  return `
    <section aria-labelledby="expensesTitle">
      <div class="panel-head">
        <h2 class="vh" id="expensesTitle">Gastos compartidos</h2>
        ${list.length ? `<button type="button" class="mini-btn" onclick="withPlan('export', exportExpenses)">${ic('receipt', 16)} Excel${isFull() ? '' : ' · Completo'}</button>` : '<span class="panel-hint">Añade uno con ＋</span>'}
      </div>
      <div class="balance-hero">
        <p>${net > 0.004 ? 'En total te deben' : net < -0.004 ? 'En total debes' : 'Estás en paz con todos'}</p>
        <p class="balance-big ${net > 0.004 ? 'is-plus' : net < -0.004 ? 'is-minus' : ''}">${money(Math.abs(net))}</p>
      </div>
      <div class="debt-list">
        ${mine.length ? mine.map(debtRow).join('') : '<p class="empty" style="text-align:start;padding:0.9rem 1.25rem;margin:0;">No debes nada y nadie te debe nada.</p>'}
        ${others.length ? `<button type="button" class="list-link" onclick="showAllDebts = !showAllDebts; renderView()">${showAllDebts ? 'Ocultar' : 'Ver'} las deudas entre los demás (${others.length})</button>` : ''}
        ${showAllDebts ? others.map(debtRow).join('') : ''}
      </div>
      ${noPayer.length ? `<p class="payer-warning">${ic('alert', 18)}<span>${noPayer.length === 1 ? 'Un gasto no tiene' : `${noPayer.length} gastos no tienen`} «quién pagó» y no cuenta${noPayer.length === 1 ? '' : 'n'} en el balance. Toca «¿Quién pagó?» para elegirlo.</span></p>` : ''}
      ${budgetHtml(list)}
      ${fixedListHtml()}
      <p class="section-label">Gastos</p>
      ${expensesByMonthHtml(list)}
      ${moves.length ? `
        <p class="section-label">Movimientos</p>
        <div class="moves">${moves.map((a) => `<p><span><strong>${esc(a.memberName)}</strong> ${esc(a.title)} · ${relTime(a.createdAt)}</span></p>`).join('')}</div>` : ''}
    </section>
  `
}

function expenseCard(exp) {
  const isOpen = openExpenses.has(exp.id)
  const owedSplits = exp.splits.filter((sp) => sp.memberId !== exp.paidBy)
  const owed = owedSplits.reduce((sum, sp) => sum + euroFor(exp, sp), 0)
  const back = owedSplits.filter((sp) => sp.paid).reduce((sum, sp) => sum + euroFor(exp, sp), 0)
  const pct = owed > 0 ? Math.round((back / owed) * 100) : 100
  const sub = [
    exp.paidBy ? `Pagó <strong>${esc(nameOf(exp.paidBy))}</strong>` : '',
    exp.fixedId ? '🔄 Fijo' : '',
    exp.hasReceipt ? '🧾 Ticket' : '',
    exp.visibility === 'selected' ? '🔒 Privado' : '',
  ].filter(Boolean).join(' · ')
  return `
    <article class="expense-card ${exp.allPaid ? 'is-complete' : ''} ${isOpen ? 'is-open' : ''}">
      <button type="button" class="expense-head-btn" onclick="toggleExpense('${exp.id}')" aria-expanded="${isOpen}">
        <span class="expense-head-copy">
          <span class="expense-title">${esc(exp.title)}</span>
          <span class="expense-sub">${sub}</span>
        </span>
        <span class="expense-total">${money(exp.total)}</span>
      </button>
      ${exp.paidBy ? `
        <div class="expense-bar" aria-hidden="true"><i style="width:${pct}%"></i></div>
        <p class="expense-progress">${pct >= 100 ? '✓ Todo devuelto' : `Devuelto ${money(back)} de ${money(owed)}${isOpen ? '' : ' · toca para ver las partes'}`}</p>
      ` : `<button type="button" class="chip-filter is-warning" onclick="openPayerPicker('${exp.id}')">¿Quién pagó?</button>`}
      ${isOpen ? `
        <div class="expense-shares">
          ${exp.splits.map((sp) => {
            const m = memberById(sp.memberId)
            const isPayer = sp.memberId === exp.paidBy
            const canPay = sp.memberId === DATA.me.id || DATA.me.role === 'admin' || exp.paidBy === DATA.me.id
            const state = isPayer ? 'Lo pagó' : sp.paid ? `Devuelto${sp.paidAt ? ' · ' + relTime(sp.paidAt) : ''}` : exp.paidBy ? `Debe a ${esc(nameOf(exp.paidBy))}` : 'Pendiente'
            return `
              <div class="split-row ${sp.paid ? 'is-paid' : ''}">
                <div class="split-person">
                  ${avatar(m, 30)}
                  <div>
                    <p class="split-name">${esc(m ? m.name : '?')}${sp.memberId === DATA.me.id ? ' <span class="tag tag--plain">tú</span>' : ''}${exp.splitMode === 'percent' ? ` <span class="meta-text">(${sp.value}%)</span>` : ''}</p>
                    <p class="split-amount">${money(euroFor(exp, sp))} · ${state}</p>
                  </div>
                </div>
                ${isPayer ? '<span class="tag tag--repeat">Pagó</span>' : canPay
                  ? `<button onclick="toggleExpensePaid('${exp.id}', '${sp.memberId}', ${!sp.paid})" class="paid-btn ${sp.paid ? 'is-paid' : ''}">${sp.paid ? '✓ Pagado' : 'Marcar pagado'}</button>`
                  : `<span class="meta-text">${sp.paid ? '✓ Pagado' : 'Pendiente'}</span>`}
              </div>`
          }).join('')}
          <div class="expense-tools">
            ${exp.hasReceipt
              ? `<button onclick="viewReceipt('${exp.id}')" class="mini-btn">🧾 Ver ticket</button>`
              : `<button onclick="withPlan('receipts', () => pickReceipt('${exp.id}'))" class="mini-btn">${isFull() ? '' : '🔒 '}📷 Añadir ticket</button>`}
            ${exp.canManage ? `<button onclick="openExpenseModal('${exp.id}')" class="mini-btn">✎ Editar</button>` : ''}
          </div>
        </div>` : ''}
    </article>
  `
}

function toggleExpense(id) {
  if (openExpenses.has(id)) openExpenses.delete(id)
  else openExpenses.add(id)
  renderView()
}

// Partes pendientes entre dos personas, calculadas con lo que se ve.
function pairItems(x, y) {
  const items = []
  for (const exp of DATA.expenses) {
    if (!exp.paidBy) continue
    for (const sp of exp.splits) {
      if (sp.paid || sp.memberId === exp.paidBy) continue
      if ((sp.memberId === x && exp.paidBy === y) || (sp.memberId === y && exp.paidBy === x)) items.push({ exp, sp })
    }
  }
  return items
}

function openSettle(from, to) {
  const items = pairItems(from, to)
  const total = items.reduce((sum, it) => sum + (it.sp.memberId === from ? euroFor(it.exp, it.sp) : -euroFor(it.exp, it.sp)), 0)
  const meFrom = from === DATA.me.id
  const meTo = to === DATA.me.id
  $('#modalBody').innerHTML = `
    <p class="hint" style="margin:0 0 0.7rem;">${meFrom ? 'Cuando le des el dinero, márcalo aquí.' : `Marca que ${esc(nameOf(from))} ya ${meTo ? 'te' : 'le'} ha pagado.`} Se marcarán como pagadas estas partes:</p>
    <div class="breakdown">
      ${items.map((it) => `<div class="${it.sp.memberId === from ? '' : 'is-minus'}"><span>${esc(it.exp.title)} · parte de ${esc(nameOf(it.sp.memberId))}</span><span>${it.sp.memberId === from ? '' : '− '}${money(euroFor(it.exp, it.sp))}</span></div>`).join('')}
      <div class="is-total"><span>${meFrom ? 'Pagas' : `${esc(memberById(from)?.name || '')} paga`}</span><span>${money(total)}</span></div>
    </div>
    <div class="sheet-actions">
      <button type="button" class="btn-dark" onclick="confirmSettle('${from}', '${to}')">${meFrom ? 'Ya le he pagado' : 'Marcar como saldado'}</button>
    </div>
  `
  openModal(meFrom ? `Pagar a ${memberById(to)?.name || ''}` : meTo ? `Saldar con ${memberById(from)?.name || ''}` : `${memberById(from)?.name || ''} → ${memberById(to)?.name || ''}`)
}

async function confirmSettle(from, to) {
  try {
    const result = await api('/balance/settle', { method: 'POST', body: { from, to } })
    closeModal()
    await loadData()
    toast(`Cuentas saldadas (${money(result.amount)})`, 'ok', {
      label: 'Deshacer',
      run: async () => {
        try { await api('/balance/unsettle', { method: 'POST', body: { items: result.items } }); await loadData() } catch (e) { toast(e.message, 'error') }
      },
    })
  } catch (e) { toast(e.message, 'error') }
}

async function toggleExpensePaid(expId, memberId, paid) {
  try { await api('/expenses/' + expId + '/paid', { method: 'POST', body: { memberId, paid } }); await loadData() } catch (err) { toast(err.message, 'error') }
}

// Elegir quién pagó un gasto antiguo que no lo tiene.
function openPayerPicker(expId) {
  const exp = DATA.expenses.find((x) => x.id === expId)
  if (!exp) return
  $('#modalBody').innerHTML = `
    <p class="hint" style="margin:0 0 0.7rem;">Elige quién adelantó el dinero de «${esc(exp.title)}». Su parte contará como pagada y el resto le deberá la suya.</p>
    <div class="people-picker">${DATA.members.map((m) => `<button type="button" class="person-chip" onclick="setExpensePayer('${exp.id}', '${m.id}')">${avatar(m, 30)}${m.id === DATA.me.id ? 'Yo' : esc(m.name)}</button>`).join('')}</div>
  `
  openModal('¿Quién pagó?')
}
function expenseBody(exp, extra = {}) {
  return {
    title: exp.title, total: exp.total, recurring: exp.recurring, cycleLabel: exp.cycleLabel, splitMode: exp.splitMode,
    visibility: exp.visibility, paidBy: exp.paidBy || '', splits: exp.splits.map((s) => ({ memberId: s.memberId, value: s.value })), ...extra,
  }
}
async function setExpensePayer(expId, memberId) {
  const exp = DATA.expenses.find((x) => x.id === expId)
  try {
    await api('/expenses/' + expId, { method: 'PATCH', body: expenseBody(exp, { paidBy: memberId }) })
    closeModal()
    await loadData()
    toast('Guardado. Ya cuenta en el balance.', 'ok')
  } catch (e) { toast(e.message, 'error') }
}

// ---- presupuesto, gastos fijos, ticket y Excel ----
const MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
function monthLabel(period) {
  const [y, m] = String(period).split('-').map(Number)
  const name = MONTHS_ES[m - 1] || ''
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}${y !== Number(DATA.today.slice(0, 4)) ? ' ' + y : ''}`
}
const EVERY_LABEL = { 1: 'Cada mes', 2: 'Cada 2 meses', 3: 'Cada 3 meses', 6: 'Cada 6 meses', 12: 'Cada año' }

function budgetHtml(list) {
  const month = DATA.today.slice(0, 7)
  // El total del servidor incluye los gastos privados que esta persona no ve.
  const spent = Math.max(Number(DATA.monthSpent) || 0, list.filter((e) => e.period === month).reduce((sum, e) => sum + Number(e.total), 0))
  const budget = Number(DATA.budget) || 0
  const pct = budget ? Math.round((spent / budget) * 100) : 0
  const isAdmin = DATA.me.role === 'admin'
  if (!budget && !isAdmin && !spent) return ''
  return `
    <div class="budget-card">
      <div class="budget-top">
        <span>Gastado en ${esc(monthLabel(month).toLowerCase())}</span>
        <b>${money(spent)}${budget ? ` <small>de ${money0(budget)}</small>` : ''}</b>
      </div>
      ${budget ? `
        <div class="expense-bar budget-bar ${pct > 100 ? 'is-over' : pct >= 85 ? 'is-warn' : ''}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(pct, 100)}" aria-label="Presupuesto usado"><i style="width:${Math.min(pct, 100)}%"></i></div>
        <p class="expense-progress">${spent > budget ? `⚠️ Te has pasado ${money(spent - budget)}` : `Quedan ${money(budget - spent)} este mes (${pct}% usado)`}</p>` : ''}
      ${isAdmin ? `<button type="button" class="link-btn" onclick="withPlan('fixed', editBudget)">${isFull() ? '' : '🔒 '}${budget ? 'Cambiar presupuesto' : 'Poner un presupuesto mensual'}</button>` : ''}
    </div>`
}

async function editBudget() {
  const value = await askText('Presupuesto mensual', 'Lo que la casa quiere gastar como máximo cada mes. Pon 0 para quitarlo.', { type: 'text', inputmode: 'decimal', value: DATA.budget ? String(DATA.budget).replace('.', ',') : '', placeholder: 'Ej. 1500', maxlength: 12 }, { okLabel: 'Guardar' })
  if (value === null) return
  const budget = Number(String(value).replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, ''))
  if (!Number.isFinite(budget)) return toast('Escribe un número.', 'error')
  try { await api('/budget', { method: 'PUT', body: { budget } }); await loadData(); toast(budget ? 'Presupuesto guardado.' : 'Presupuesto quitado.', 'ok') } catch (e) { toast(e.message, 'error') }
}

function fixedListHtml() {
  const list = DATA.fixedExpenses || []
  const rows = list.map((f) => {
    const sub = [`${EVERY_LABEL[f.everyMonths] || 'Cada mes'}, día ${f.day}`, f.paidBy ? `paga ${esc(nameOf(f.paidBy))}` : '', `próximo: ${esc(monthLabel(f.nextPeriod).toLowerCase())}`].filter(Boolean).join(' · ')
    return `
      <button type="button" class="fixed-row" onclick="openFixedModal('${f.id}')">
        <span class="fixed-copy"><span class="expense-title">🔄 ${esc(f.title)}</span><span class="expense-sub">${sub}</span></span>
        <span class="expense-total">${money(f.total)}</span>
      </button>`
  }).join('')
  return `
    <p class="section-label">Gastos fijos</p>
    ${rows || '<p class="hint" style="padding:0 1rem;margin:0 0 0.4rem;">Alquiler, luz, internet… Apúntalos una vez y se añaden solos cada mes.</p>'}
    <button type="button" class="list-link" onclick="withPlan('fixed', () => openExpenseModal(null, true))">${isFull() ? '' : '🔒 '}+ Añadir gasto fijo</button>`
}

function expensesByMonthHtml(list) {
  if (!list.length) return '<p class="empty">No hay gastos registrados</p>'
  const groups = new Map()
  for (const exp of list) {
    if (!groups.has(exp.period)) groups.set(exp.period, [])
    groups.get(exp.period).push(exp)
  }
  return [...groups.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([period, items]) => `
      <div class="group-head"><b aria-hidden="true">🗓️</b> ${esc(monthLabel(period))} · ${money(items.reduce((sum, e) => sum + Number(e.total), 0))}<i></i></div>
      ${items.map((exp) => expenseCard(exp)).join('')}`)
    .join('')
}

function openFixedModal(id) {
  const f = (DATA.fixedExpenses || []).find((x) => x.id === id)
  if (!f) return
  draft = {
    fixedId: f.id, title: f.title, total: f.total, repeat: f.everyMonths, day: f.day, startNow: false,
    splitMode: f.splitMode, visibility: f.visibility, paidBy: f.paidBy || '', canManage: f.canManage,
    splits: f.splits.map((s) => ({ memberId: s.memberId, value: s.value })),
  }
  const equal = makeEqualSplits(draft.splits.map((s) => s.memberId), draft.splitMode, draft.total)
  draft.custom = draft.splits.some((s, i) => Math.abs(s.value - (equal[i]?.value ?? 0)) > 0.02)
  renderExpenseModal()
  openModal('Gasto fijo')
}

async function removeFixed(id) {
  const f = (DATA.fixedExpenses || []).find((x) => x.id === id)
  if (!(await askConfirm(`¿Dejar de repetir «${f ? f.title : 'este gasto'}»?`, 'Los gastos ya apuntados se quedan como están.', { okLabel: 'Dejar de repetir', danger: true }))) return
  try { await api('/fixed-expenses/' + id, { method: 'DELETE' }); closeModal(); await loadData(); toast('Ya no se repetirá.', 'ok') } catch (e) { toast(e.message, 'error') }
}

// Foto del ticket: se reduce en el móvil (máx. 1600 px, JPEG) antes de subirla.
let receiptTarget = null
function pickReceipt(expId) {
  receiptTarget = expId
  let input = document.getElementById('receiptInput')
  if (!input) {
    input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.id = 'receiptInput'
    input.hidden = true
    input.onchange = () => { const file = input.files[0]; input.value = ''; if (file) uploadReceipt(receiptTarget, file) }
    document.body.appendChild(input)
  }
  input.click()
}
async function shrinkImage(file) {
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return file
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob || file), 'image/jpeg', 0.8))
}
async function uploadReceipt(expId, file) {
  toast('Subiendo el ticket…')
  try {
    const blob = await shrinkImage(file)
    const res = await fetch('/api/expenses/' + expId + '/receipt', {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': blob.type || 'image/jpeg' },
      body: blob,
    }).catch(() => null)
    if (!res) throw new Error('Sin conexión: el ticket necesita internet para subirse.')
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'No se pudo subir el ticket.')
    closeModal()
    await loadData()
    toast('Ticket guardado.', 'ok')
  } catch (e) { toast(e.message, 'error') }
}
async function viewReceipt(expId) {
  const exp = DATA.expenses.find((x) => x.id === expId)
  $('#modalBody').innerHTML = '<p class="hint">Cargando el ticket…</p>'
  openModal(`Ticket · ${exp ? exp.title : ''}`)
  try {
    const res = await fetch('/api/expenses/' + expId + '/receipt', { headers: { Authorization: 'Bearer ' + TOKEN } })
    if (!res.ok) throw new Error('No se pudo cargar el ticket.')
    const url = URL.createObjectURL(await res.blob())
    $('#modalBody').innerHTML = `
      <a href="${url}" target="_blank" rel="noopener"><img class="receipt-img" src="${url}" alt="Foto del ticket de ${esc(exp ? exp.title : '')}" /></a>
      <div class="sheet-actions">
        <button type="button" class="btn-ghost" onclick="pickReceipt('${expId}')">📷 Cambiar foto</button>
        <button type="button" class="btn-ghost" style="color:var(--rose);" onclick="removeReceipt('${expId}')">Quitar ticket</button>
      </div>`
  } catch (e) { $('#modalBody').innerHTML = `<p class="hint">${esc(e.message)}</p>` }
}
async function removeReceipt(expId) {
  if (!(await askConfirm('¿Quitar la foto del ticket?', '', { okLabel: 'Quitar', danger: true }))) return
  try { await api('/expenses/' + expId + '/receipt', { method: 'DELETE' }); closeModal(); await loadData() } catch (e) { toast(e.message, 'error') }
}

// Excel: CSV con «;» y coma decimal, que Excel en español abre directamente.
function exportExpenses() {
  const list = [...DATA.expenses].sort((a, b) => b.period.localeCompare(a.period) || b.createdAt.localeCompare(a.createdAt))
  if (!list.length) return toast('Todavía no hay gastos que exportar.', 'error')
  const people = [...DATA.members, ...(DATA.formerMembers || [])].filter((m) => list.some((e) => e.splits.some((s) => s.memberId === m.id)))
  const num = (n) => (Math.round(Number(n) * 100) / 100).toFixed(2).replace('.', ',')
  // Comillas siempre, y un apóstrofo delante de =, +, - o @ para que Excel no lo tome como fórmula.
  const cell = (v) => `"${String(v ?? '').replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`
  const header = ['Mes', 'Fecha', 'Concepto', 'Importe', 'Pagó', 'Tipo', ...people.map((m) => `Parte de ${m.name}`), 'Pendiente de devolver']
  const rows = list.map((e) => {
    const pending = e.splits.filter((s) => !s.paid && s.memberId !== e.paidBy).reduce((sum, s) => sum + euroFor(e, s), 0)
    return [
      `${monthLabel(e.period).split(' ')[0]} ${e.period.slice(0, 4)}`, new Date(e.createdAt).toLocaleDateString('es-ES'), e.title, num(e.total),
      e.paidBy ? memberById(e.paidBy)?.name || '' : '', e.fixedId ? 'Fijo' : 'Puntual',
      ...people.map((m) => { const s = e.splits.find((x) => x.memberId === m.id); return s ? num(euroFor(e, s)) : '' }),
      num(pending),
    ]
  })
  const csv = '﻿' + [header, ...rows].map((r) => r.map(cell).join(';')).join('\r\n')
  const name = `gastos-${(DATA.household?.name || 'casa').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${DATA.today}.csv`
  const file = new File([csv], name, { type: 'text/csv' })
  if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file], title: 'Gastos' }).catch(() => {})
    return
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  toast('Descargado. Ábrelo con Excel.', 'ok')
}

async function removeExpense(expId) {
  const exp = DATA.expenses.find((x) => x.id === expId)
  if (!(await askConfirm(`¿Eliminar «${exp ? exp.title : 'este gasto'}»?`, 'Se quitará de la lista y del balance.', { okLabel: 'Eliminar', danger: true }))) return
  try { await api('/expenses/' + expId, { method: 'DELETE' }); closeModal(); await loadData() } catch (err) { toast(err.message, 'error') }
}

// =========================================================
// 7b. AGENDA FAMILIAR
// =========================================================
// Citas, cumpleaños, cole… Los que se repiten (cada semana, mes o año) se
// calculan al vuelo con occursOn, igual que en el servidor (server/calendar.js).
const pad2 = (n) => String(n).padStart(2, '0')
const keyOf = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
const dateOf = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12) }
const plusDays = (key, n) => { const d = dateOf(key); d.setDate(d.getDate() + n); return keyOf(d) }
const REPEAT_LABEL = { none: 'No se repite', weekly: 'Cada semana', monthly: 'Cada mes', yearly: 'Cada año (cumpleaños…)' }

function occursOn(event, day) {
  if (!event.repeat || event.repeat === 'none') return event.date === day
  if (day < event.date) return false
  const a = dateOf(event.date)
  const b = dateOf(day)
  if (event.repeat === 'weekly') return a.getDay() === b.getDay()
  if (event.repeat === 'monthly') return b.getDate() === Math.min(a.getDate(), new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate())
  if (event.repeat === 'yearly') {
    if (a.getMonth() === 1 && a.getDate() === 29 && b.getMonth() === 1) return b.getDate() === new Date(b.getFullYear(), 2, 0).getDate()
    return a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  }
  return false
}
function eventsOn(day) {
  return (DATA.events || []).filter((e) => occursOn(e, day)).sort((x, y) => (x.time || '99').localeCompare(y.time || '99'))
}
function eventFor(e) {
  return e.memberIds && e.memberIds.length ? e.memberIds.map((id) => memberById(id)?.name).filter(Boolean).join(', ') : 'Toda la casa'
}

let agendaDay = null
function agendaGo(days) { agendaDay = plusDays(agendaDay || DATA.today, days); renderView() }
function agendaPick(day) { agendaDay = day; renderView() }

function eventRow(e) {
  const icon = e.repeat === 'yearly' ? '🎂' : e.repeat === 'none' ? '📅' : '🔁'
  return `
    <button type="button" class="event-row" onclick="openEventModal('${e.id}')">
      <span class="event-time">${e.time ? esc(e.time) : 'Todo el día'}</span>
      <span class="event-copy"><span class="event-title">${icon} ${esc(e.title)}</span><span class="event-meta">${esc(eventFor(e))}${e.repeat !== 'none' ? ` · ${esc(REPEAT_LABEL[e.repeat])}` : ''}</span></span>
    </button>`
}

function renderAgenda() {
  const selected = agendaDay || DATA.today
  // Semana de lunes a domingo que contiene el día elegido.
  const sel = dateOf(selected)
  const monday = plusDays(selected, -((sel.getDay() + 6) % 7))
  const week = Array.from({ length: 7 }, (_, i) => plusDays(monday, i))
  const monthName = sel.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })
  const upcoming = []
  for (let i = 1; i <= 30 && upcoming.length < 25; i++) {
    const day = plusDays(selected, i)
    const list = eventsOn(day)
    if (list.length) upcoming.push({ day, list })
  }
  const todays = eventsOn(selected)
  const dayTitle = (day) => day === DATA.today ? 'Hoy' : day === plusDays(DATA.today, 1) ? 'Mañana' : dateOf(day).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
  return `
    <section class="panel agenda" aria-labelledby="agendaTitle">
      <div class="panel-head">
        <h2 class="panel-title" id="agendaTitle">Agenda · <span class="agenda-month">${esc(monthName)}</span></h2>
        <div class="agenda-nav">
          <button type="button" onclick="agendaGo(-7)" aria-label="Semana anterior">‹</button>
          <button type="button" onclick="agendaPick(DATA.today)" class="agenda-today">Hoy</button>
          <button type="button" onclick="agendaGo(7)" aria-label="Semana siguiente">›</button>
        </div>
      </div>
      <div class="week-strip" role="group" aria-label="Días de la semana">
        ${week.map((day) => {
          const d = dateOf(day)
          const has = eventsOn(day).length
          return `<button type="button" class="week-day ${day === selected ? 'is-selected' : ''} ${day === DATA.today ? 'is-today' : ''}" onclick="agendaPick('${day}')" aria-pressed="${day === selected}" aria-label="${esc(dayTitle(day))}${has ? `, ${has} evento${has > 1 ? 's' : ''}` : ''}">
            <span>${d.toLocaleDateString('es-ES', { weekday: 'narrow' })}</span><b>${d.getDate()}</b><i ${has ? '' : 'hidden'}></i>
          </button>`
        }).join('')}
      </div>
      <p class="section-label">${esc(dayTitle(selected))}</p>
      ${todays.length ? todays.map(eventRow).join('') : `<p class="empty" style="text-align:start;padding:0.8rem 1rem;">Nada apuntado. <button type="button" class="link-btn" onclick="openEventModal(null, '${selected}')">Añadir algo</button></p>`}
      ${upcoming.length
        ? upcoming.map((g) => `<p class="section-label">${esc(dayTitle(g.day))}</p>${g.list.map(eventRow).join('')}`).join('')
        : '<p class="hint" style="padding:0.8rem 1rem;">Nada más en los próximos 30 días.</p>'}
    </section>
  `
}

let eventDraft = null
function openEventModal(id, day) {
  const e = id ? (DATA.events || []).find((x) => x.id === id) : null
  eventDraft = e
    ? { id: e.id, title: e.title, date: e.date, time: e.time, repeat: e.repeat, memberIds: [...e.memberIds], notes: e.notes, canManage: e.canManage }
    : { title: '', date: day || agendaDay || DATA.today, time: '', repeat: 'none', memberIds: [], notes: '', canManage: true }
  renderEventModal()
  openModal(e ? (e.canManage ? 'Editar evento' : 'Evento') : 'Nuevo en la agenda')
}
function eventDraftFromForm() {
  if (!eventDraft || !document.getElementById('evTitle')) return
  eventDraft.title = $('#evTitle').value
  eventDraft.date = $('#evDate').value
  eventDraft.time = $('#evTime').value
  eventDraft.repeat = $('#evRepeat').value
  eventDraft.notes = $('#evNotes').value
}
function toggleEventMember(id) {
  eventDraftFromForm()
  eventDraft.memberIds = eventDraft.memberIds.includes(id) ? eventDraft.memberIds.filter((x) => x !== id) : [...eventDraft.memberIds, id]
  renderEventModal()
}
function renderEventModal() {
  const d = eventDraft
  const ro = !d.canManage ? 'disabled' : ''
  $('#modalBody').innerHTML = `
    <label class="field"><span>¿Qué es?</span><input id="evTitle" type="text" maxlength="120" value="${esc(d.title)}" placeholder="Ej. Dentista de Sofía, Cumpleaños de la abuela" ${ro} /></label>
    <div class="field-row">
      <label class="field"><span>Día</span><input id="evDate" type="date" value="${esc(d.date)}" ${ro} /></label>
      <label class="field"><span>Hora (opcional)</span><input id="evTime" type="time" value="${esc(d.time)}" ${ro} /></label>
    </div>
    <label class="field"><span>¿Se repite?</span>
      <select id="evRepeat" ${ro}>${Object.entries(REPEAT_LABEL).map(([k, v]) => `<option value="${k}" ${d.repeat === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    </label>
    <p class="field-label">¿Para quién? <span class="meta-text">(sin elegir a nadie, es para toda la casa)</span></p>
    <div class="people-picker">
      ${DATA.members.map((m) => `<button type="button" class="person-chip ${d.memberIds.includes(m.id) ? 'is-active' : ''}" aria-pressed="${d.memberIds.includes(m.id)}" onclick="toggleEventMember('${m.id}')" ${ro}>${avatar(m, 28)}${m.id === DATA.me.id ? 'Yo' : esc(m.name)}</button>`).join('')}
    </div>
    <label class="field" style="margin-top:0.8rem;"><span>Notas (opcional)</span><textarea id="evNotes" rows="2" maxlength="400" placeholder="Dirección, qué llevar…" ${ro}>${esc(d.notes)}</textarea></label>
    <p class="hint" style="margin:0;">Ese día aparecerá en el recordatorio de la mañana de quien sea.</p>
    ${d.canManage ? `
      <div class="sheet-actions">
        <button type="button" class="btn-dark" onclick="submitEvent()">${d.id ? 'Guardar cambios' : 'Añadir a la agenda'}</button>
        ${d.id ? `<button type="button" class="btn-ghost" style="color:var(--rose);" onclick="removeEvent('${d.id}')">Quitar de la agenda</button>` : ''}
      </div>` : '<p class="hint">Solo quien lo creó o un administrador puede cambiarlo.</p>'}
  `
}
async function submitEvent() {
  eventDraftFromForm()
  const d = eventDraft
  if (!d.title.trim()) return toast('Escribe qué es.', 'error')
  if (!d.date) return toast('Elige el día.', 'error')
  const body = { title: d.title.trim(), date: d.date, time: d.time, repeat: d.repeat, memberIds: d.memberIds, notes: d.notes }
  try {
    if (d.id) await api('/events/' + d.id, { method: 'PATCH', body })
    else await api('/events', { method: 'POST', body })
    agendaDay = d.date
    closeModal()
    await loadData()
    toast(d.id ? 'Evento actualizado.' : 'Añadido a la agenda.', 'ok')
  } catch (e) { toast(e.message, 'error') }
}
async function removeEvent(id) {
  const e = (DATA.events || []).find((x) => x.id === id)
  if (!(await askConfirm(`¿Quitar «${e ? e.title : 'este evento'}» de la agenda?`, e && e.repeat !== 'none' ? 'Se quitarán también las próximas repeticiones.' : '', { okLabel: 'Quitar', danger: true }))) return
  try { await api('/events/' + id, { method: 'DELETE' }); closeModal(); await loadData() } catch (err) { toast(err.message, 'error') }
}

// =========================================================
// 8. VISTA ACTIVIDAD
// =========================================================
function renderActivity() {
  const logs = DATA.activity
  const repeats = DATA.repeatCompletions || []
  return `
    <section class="panel" aria-labelledby="activityTitle">
      <div class="panel-head">
        <h2 class="panel-title" id="activityTitle">Historial de Actividad</h2>
        <span class="panel-hint">${logs.length + repeats.length} registros</span>
      </div>
      ${repeats.length ? `
        <div class="repeat-box">
          <div class="repeat-head">
            <p class="repeat-title">🔁 Registros de hoy</p>
            <span class="panel-hint">${repeats.length}</span>
          </div>
          ${repeats.map((r) => `
            <div class="repeat-row">
              ${avatar({ name: r.memberName, color: r.memberColor, avatar: r.memberAvatar }, 26)}
              <div style="min-width:0;flex:1;">
                <p class="repeat-text">${esc(r.title)}${r.note ? ` · <span>${esc(r.note)}</span>` : ''}</p>
                <p class="repeat-sub">${esc(r.memberName)} · ${relTime(r.completedAt)}</p>
              </div>
            </div>
          `).join('')}
        </div>
      ` : ''}
      ${logs.length === 0 ? '<p class="empty">Aún no hay movimientos registrados.</p>' : ''}
      ${logs.map((log) => `
        <div class="activity-item">
          ${avatar({ name: log.memberName, color: log.memberColor, avatar: log.memberAvatar }, 32)}
          <div class="activity-copy">
            <p class="activity-text"><strong>${esc(log.memberName)}</strong> ${esc(log.title)}</p>
            <p class="activity-time">${relTime(log.createdAt)}${log.detail ? ` · ${esc(log.detail)}` : ''}</p>
          </div>
        </div>
      `).join('')}
    </section>
  `
}

// =========================================================
// 9. MODALES DE CREACIÓN / EDICIÓN
// =========================================================
let draft = null

// Al abrir una hoja, el foco entra en ella; al cerrarla, vuelve al botón
// que la abrió (importante con teclado y lector de pantalla).
const focusReturn = {}
function focusSheet(overlay) {
  const panel = overlay.querySelector('.sheet-panel')
  const first = panel.querySelector('.sheet-body input:not([type=hidden]), .sheet-body select, .sheet-body textarea, .sheet-body button') || panel.querySelector('button')
  if (first) setTimeout(() => first.focus({ preventScroll: true }), 30)
}
function openModal(title) {
  const overlay = $('#modalOverlay')
  if (overlay.classList.contains('hidden')) focusReturn.modal = document.activeElement
  $('#modalTitle').textContent = title
  overlay.classList.remove('hidden')
  overlay.querySelector('.sheet-panel').scrollTop = 0
  focusSheet(overlay)
}
function closeModal() {
  $('#modalOverlay').classList.add('hidden')
  draft = null
  if (focusReturn.modal && document.contains(focusReturn.modal)) focusReturn.modal.focus({ preventScroll: true })
  focusReturn.modal = null
}

function openCreateModal(forcedType) {
  const type = forcedType || (currentTab === 'gastos' ? 'expense' : currentTab === 'agenda' ? 'event' : 'task')
  if (type === 'expense') return openExpenseModal()
  if (type === 'event') return openEventModal()
  return openTaskModal()
}

// ---- Compra ----
// La compra se añade siempre desde la barra de la lista (chips + revisión).

// ---- Tarea ----
const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

// Guarda en el borrador lo que la persona ha escrito antes de volver a pintar
// el formulario (al cambiar visibilidad, frecuencia o participantes).
function taskDraftFromForm() {
  if (!draft || !document.getElementById('taskTitle')) return
  draft.title = $('#taskTitle').value
  draft.notes = $('#taskNotes').value
  if ($('#taskCat')) draft.category = $('#taskCat').value
  if ($('#taskRec')) draft.recurrence = $('#taskRec').value
  if ($('#taskDue')) draft.dueDate = $('#taskDue').value
  if ($('#taskWeekday')) draft.weekday = Number($('#taskWeekday').value)
  if ($('#taskInterval')) draft.intervalDays = Number($('#taskInterval').value) || 1
  if ($('#taskAssigned')) {
    let value = $('#taskAssigned').value
    if (value === '__rot' && !isFull()) { value = ''; offerUpgrade('rotation') }
    draft.rotationOn = value === '__rot'
    if (!draft.rotationOn) draft.assignedTo = value
  }
  if ($('#taskAllowNotes')) draft.allowNotes = $('#taskAllowNotes').checked
  if ($('#taskMultiPerDay')) draft.multiPerDay = $('#taskMultiPerDay').checked
  if ($('#taskRemind')) draft.remindAt = $('#taskRemind').value
  draft.noteOptions = [...noteOptionsDraft]
}

function toggleRotation(id) {
  taskDraftFromForm()
  draft.rotation = draft.rotation.includes(id) ? draft.rotation.filter((x) => x !== id) : [...draft.rotation, id]
  renderTaskModal()
}

function addNoteOption() {
  const input = $('#noteOptionInput')
  const value = (input?.value || '').trim().replace(/\s+/g, ' ')
  if (!value) return
  if (!noteOptionsDraft.includes(value)) noteOptionsDraft.push(value)
  taskDraftFromForm()
  renderTaskModal()
  const field = $('#noteOptionInput')
  if (field) field.focus()
}

function removeNoteOption(index) {
  noteOptionsDraft.splice(index, 1)
  taskDraftFromForm()
  renderTaskModal()
}

function openTaskModal(taskId) {
  const t = taskId ? DATA.tasks.find((x) => x.id === taskId) : null
  draft = t
    ? {
        id: t.id, title: t.title, notes: t.notes || '', category: t.category,
        visibility: t.visibility, recurrence: t.recurrence, intervalDays: t.intervalDays || 1,
        weekday: Number.isInteger(t.weekday) ? t.weekday : -1,
        dueDate: t.dueDate || DATA.today, assignedTo: t.assignedTo || '',
        allowNotes: Boolean(t.allowNotes), multiPerDay: Boolean(t.multiPerDay),
        noteOptions: Array.isArray(t.noteOptions) ? [...t.noteOptions] : [],
        memberIds: t.allowedMemberIds || [],
        rotation: Array.isArray(t.rotation) ? [...t.rotation] : [], rotationOn: Array.isArray(t.rotation) && t.rotation.length > 1,
        remindAt: t.remindAt || '',
      }
    : {
        title: '', notes: '', category: CAT_LABEL.casa ? 'casa' : 'otros', visibility: 'all', recurrence: 'none',
        intervalDays: 1, weekday: -1, dueDate: DATA.today, assignedTo: '', memberIds: [],
        allowNotes: false, multiPerDay: false, noteOptions: [], rotation: [], rotationOn: false, remindAt: '',
      }
  noteOptionsDraft = [...draft.noteOptions]
  draft.moreOpen = draft.allowNotes || draft.multiPerDay || draft.visibility === 'selected' || Boolean(draft.notes)
  renderTaskModal()
  openModal(t ? 'Editar Tarea' : 'Nueva Tarea')
}

function renderTaskModal() {
  const d = draft
  const isAdmin = DATA.me.role === 'admin'
  const showWeekday = d.recurrence === 'weekly'
  const showInterval = d.recurrence === 'custom'
  $('#modalBody').innerHTML = `
    <div class="space-y-3">
      <label class="field">
        <span>¿Qué hay que hacer?</span>
        <input id="taskTitle" type="text" value="${esc(d.title)}" placeholder="Ej. Limpiar cocina / Bañar al bebé" />
      </label>
      <div class="field-row">
        <label class="field">
          <span>¿Cuándo?</span>
          <input id="taskDue" type="date" value="${esc(d.dueDate || DATA.today)}" />
        </label>
        <label class="field">
          <span>¿Se repite?</span>
          <select id="taskRec" onchange="taskRecurrenceChanged(this.value)">${Object.entries(REC_LABEL).map(([k, v]) => `<option value="${k}" ${d.recurrence === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
        </label>
      </div>
      <div class="field-row">
        ${showWeekday ? `
          <label class="field">
            <span>Día de la semana</span>
            <select id="taskWeekday">
              ${WEEKDAYS.map((name, i) => `<option value="${i}" ${d.weekday === i ? 'selected' : ''}>${name}</option>`).join('')}
            </select>
          </label>
        ` : showInterval ? `
          <label class="field">
            <span>Cada cuántos días</span>
            <input id="taskInterval" type="number" min="1" max="365" value="${d.intervalDays || 1}" />
          </label>
        ` : ''}
        <label class="field">
          <span>Recordármelo a las</span>
          <input id="taskRemind" type="time" value="${esc(d.remindAt || '')}" onchange="taskDraftFromForm(); renderTaskModal()" aria-describedby="taskRemindHint" />
        </label>
      </div>
      <p class="hint" id="taskRemindHint" style="margin:-0.3rem 0 0.5rem;">${d.remindAt
        ? `Llegará un aviso a las ${esc(d.remindAt)} ${d.recurrence === 'none' ? 'ese día' : 'cada vez que toque'}, si aún no está hecha.${DATA.me.hasPush ? '' : ' Activa las notificaciones en tu menú para recibirlo.'} <button type="button" class="link-btn" style="min-height:0;padding:0;" onclick="draft.remindAt=''; $('#taskRemind').value=''; taskDraftFromForm(); renderTaskModal()">Quitar aviso</button>`
        : 'Opcional. Elige una hora y te llegará una notificación para hacerla.'}</p>
      <label class="field">
        <span>¿Quién la hace?</span>
        <select id="taskAssigned" onchange="taskDraftFromForm(); renderTaskModal()">
          <option value="" ${!d.rotationOn && !d.assignedTo ? 'selected' : ''}>👨‍👩‍👦 Toda la casa (sin asignar)</option>
          ${DATA.members.map((m) => `<option value="${m.id}" ${!d.rotationOn && d.assignedTo === m.id ? 'selected' : ''}>${esc(m.name)}${m.id === DATA.me.id ? ' (tú)' : ''}</option>`).join('')}
          <option value="__rot" ${d.rotationOn ? 'selected' : ''}>${isFull() ? '🔁' : '🔒'} Por turnos (se la van pasando)</option>
        </select>
      </label>
      ${d.rotationOn ? `
        <p class="hint" style="margin:-0.3rem 0 0.5rem;">Toca a las personas en el orden en que les toca. Al completarla, pasa a la siguiente.</p>
        <div class="people-picker">
          ${DATA.members.map((m) => {
            const pos = d.rotation.indexOf(m.id)
            return `<button type="button" class="person-chip ${pos >= 0 ? 'is-active' : ''}" aria-pressed="${pos >= 0}" onclick="toggleRotation('${m.id}')">${pos >= 0 ? `<b class="turn-num">${pos + 1}</b>` : ''}${avatar(m, 28)}${esc(m.name)}</button>`
          }).join('')}
        </div>` : ''}
      <details class="more-options" ${d.moreOpen ? 'open' : ''} ontoggle="draft.moreOpen = this.open">
      <summary>Más opciones <small>categoría, notas, privacidad…</small></summary>
      <label class="field">
        <span>Categoría</span>
        <select id="taskCat">${Object.entries(CAT_LABEL).map(([k, v]) => `<option value="${esc(k)}" ${d.category === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
      </label>
      <label class="switch-row">
        <input id="taskAllowNotes" type="checkbox" ${d.allowNotes ? 'checked' : ''} onchange="taskToggleOption('allowNotes', this.checked)" />
        <span><strong>📝 Activar anotaciones al completar</strong><small>Podrás escribir una nota que quedará en Actividad.</small></span>
      </label>
      ${d.allowNotes ? `
        <div class="field">
          <span>Opciones rápidas de anotación</span>
          <span class="chips-editor">
            ${noteOptionsDraft.map((opt, oi) => `<span class="chip-item">${esc(opt)}<button type="button" onclick="removeNoteOption(${oi})" aria-label="Quitar ${esc(opt)}">×</button></span>`).join('')}
            <input id="noteOptionInput" class="chips-editor-input" type="text" placeholder="Ej. Mojado, Sucio, Ambos…">
            <button type="button" class="btn-apply-store" onclick="addNoteOption()">+</button>
          </span>
        </div>
      ` : ''}
      <label class="switch-row">
        <input id="taskMultiPerDay" type="checkbox" ${d.multiPerDay ? 'checked' : ''} onchange="taskToggleOption('multiPerDay', this.checked)" />
        <span><strong>🔁 Se repite varias veces al día</strong><small>No desaparece al completarla: lleva la cuenta de hoy y registra cada vez.</small></span>
      </label>
      <label class="field">
        <span>Notas (opcional)</span>
        <textarea id="taskNotes" rows="2" placeholder="Detalles útiles…">${esc(d.notes)}</textarea>
      </label>
      <div class="seg-control" style="grid-template-columns:1fr 1fr;">
        <button type="button" onclick="setTaskVisibility('all')" class="seg-btn ${d.visibility === 'all' ? 'is-active' : ''}">👨‍👩‍👦 Toda la familia</button>
        <button type="button" onclick="setTaskVisibility('selected')" class="seg-btn ${d.visibility === 'selected' ? 'is-active' : ''}" ${!isAdmin ? 'disabled style="opacity:.4"' : ''}>🔒 Solo algunos</button>
      </div>
      <div id="taskMembersBox" class="${d.visibility === 'selected' ? '' : 'hidden'}">
        <p class="field" style="margin-bottom:0.4rem;"><span>¿Quiénes la ven?</span></p>
        <div class="flex flex-wrap gap-2">
          ${DATA.members.map((m) => {
            const on = d.memberIds.includes(m.id)
            return `<button type="button" onclick="toggleTaskMember('${m.id}')" class="chip-item" style="${on ? 'background:var(--indigo-soft);border-color:var(--indigo);' : ''}">${avatar(m, 22)}<span>${esc(m.name)}</span></button>`
          }).join('')}
        </div>
      </div>
      </details>
      <div class="sheet-actions">
        <button onclick="submitTask()" class="btn-dark">${d.id ? 'Guardar cambios' : 'Crear tarea'}</button>
        ${d.id ? `<button onclick="removeTask('${d.id}')" class="btn-ghost" style="color:var(--rose);">Eliminar tarea</button>` : ''}
      </div>
    </div>
  `
}

async function removeTask(id) {
  const t = DATA.tasks.find((x) => x.id === id)
  if (!(await askConfirm(`¿Eliminar «${t ? t.title : 'esta tarea'}»?`, '', { okLabel: 'Sí, seguir' }))) return
  try {
    await api('/tasks/' + id, { method: 'DELETE' })
    closeModal()
    await loadData()
    toast('Tarea eliminada.', 'ok')
  } catch (e) { toast(e.message, 'error') }
}

function taskRecurrenceChanged(value) {
  taskDraftFromForm()
  draft.recurrence = value
  if (value === 'weekly' && (!Number.isInteger(draft.weekday) || draft.weekday < 0)) {
    const d = new Date((draft.dueDate || DATA.today) + 'T12:00:00')
    draft.weekday = Number.isNaN(d.getDay()) ? 1 : d.getDay()
  }
  renderTaskModal()
}

function taskToggleOption(key, value) {
  taskDraftFromForm()
  draft[key] = value
  renderTaskModal()
}

function setTaskVisibility(v) {
  taskDraftFromForm()
  draft.visibility = v
  if (v === 'selected' && !draft.memberIds.length) draft.memberIds = [DATA.me.id]
  renderTaskModal()
}
function toggleTaskMember(id) {
  taskDraftFromForm()
  draft.memberIds = draft.memberIds.includes(id) ? draft.memberIds.filter((x) => x !== id) : [...draft.memberIds, id]
  renderTaskModal()
}

async function submitTask() {
  taskDraftFromForm()
  const title = draft.title.trim()
  if (!title) return toast('Escribe la tarea.', 'error')
  const visibility = draft.visibility
  const memberIds = visibility === 'selected' ? draft.memberIds : []
  if (visibility === 'selected' && !memberIds.length) return toast('Elige al menos una persona.', 'error')
  if (draft.rotationOn && draft.rotation.length < 2) return toast('Para hacerla por turnos elige al menos dos personas.', 'error')
  const editing = Boolean(draft.id)
  const body = {
    title,
    notes: draft.notes.trim(),
    category: draft.category,
    visibility,
    recurrence: draft.recurrence,
    dueDate: draft.dueDate || DATA.today,
    weekday: draft.weekday,
    intervalDays: draft.intervalDays,
    assignedTo: draft.rotationOn ? (draft.rotation.includes(draft.assignedTo) ? draft.assignedTo : draft.rotation[0] || null) : draft.assignedTo || null,
    rotation: draft.rotationOn ? draft.rotation : [],
    allowNotes: Boolean(draft.allowNotes),
    multiPerDay: Boolean(draft.multiPerDay),
    noteOptions: draft.allowNotes ? noteOptionsDraft : [],
    remindAt: draft.remindAt || '',
    memberIds,
  }
  try {
    if (editing) await api('/tasks/' + draft.id, { method: 'PATCH', body })
    else await api('/tasks', { method: 'POST', body })
    closeModal()
    await loadData()
    toast(editing ? 'Tarea actualizada.' : 'Tarea creada.', 'ok')
  } catch (e) { toast(e.message, 'error') }
}
function openEditTask(id) { openTaskModal(id) }

// ---- Gasto ----
// Tres pasos: cuánto, quién pagó y entre quiénes (a partes iguales).
// «Ajustar partes» abre el reparto por porcentaje o importe.
function openExpenseModal(expId, fixed = false) {
  const exp = expId ? DATA.expenses.find((x) => x.id === expId) : null
  if (exp) {
    draft = {
      id: exp.id, title: exp.title, total: exp.total, cycleLabel: exp.cycleLabel || '', fixedOrigin: exp.fixedId,
      splitMode: exp.splitMode, visibility: exp.visibility, paidBy: exp.paidBy || '', canManage: exp.canManage,
      splits: exp.splits.map((s) => ({ memberId: s.memberId, value: s.value })),
    }
    const equal = makeEqualSplits(draft.splits.map((s) => s.memberId), draft.splitMode, draft.total)
    draft.custom = draft.splits.some((s, i) => Math.abs(s.value - equal[i].value) > 0.02)
  } else {
    const ids = DATA.members.map((m) => m.id)
    draft = {
      title: '', total: '', cycleLabel: '', repeat: fixed ? 1 : 0, day: Number(DATA.today.slice(8, 10)), startNow: true,
      splitMode: 'percent', visibility: 'all', paidBy: DATA.me.id, custom: false, splits: makeEqualSplits(ids, 'percent', 100),
    }
  }
  renderExpenseModal()
  openModal(exp ? 'Editar gasto' : fixed ? 'Nuevo gasto fijo' : 'Nuevo gasto')
}

function makeEqualSplits(ids, mode, total) {
  const n = ids.length
  if (!n) return []
  const target = mode === 'percent' ? 100 : Number(total) || 0
  const base = Math.floor((target / n) * 100) / 100
  const rem = Math.round((target - base * n) * 100) / 100
  return ids.map((id, i) => ({ memberId: id, value: Number((base + (i === 0 ? rem : 0)).toFixed(2)) }))
}

function joinNames(list) { return list.length > 1 ? `${list.slice(0, -1).join(', ')} y ${list[list.length - 1]}` : list[0] || '' }

// «Lucía y Marco te deberán su parte.» / «Tú y Marco le deberéis su parte a Lucía.»
function debtorsSentence(d) {
  const debtors = d.splits.map((s) => s.memberId).filter((id) => id !== d.paidBy)
  if (!d.paidBy) return 'Elige quién lo pagó para que cuente en el balance.'
  if (!debtors.length) return 'Nadie más tiene que devolver nada.'
  const names = joinNames(debtors.map((id) => (id === DATA.me.id ? 'tú' : memberById(id)?.name || '?')))
  const cap = names.charAt(0).toUpperCase() + names.slice(1)
  const plural = debtors.length > 1
  if (d.paidBy === DATA.me.id) return `${esc(cap)} te deberá${plural ? 'n' : ''} su parte.`
  const withMe = debtors.includes(DATA.me.id)
  const verb = withMe ? (plural ? 'le deberéis' : 'le deberás') : plural ? 'le deberán' : 'le deberá'
  return `${esc(cap)} ${verb} ${withMe && !plural ? 'tu' : 'su'} parte a <strong>${esc(memberById(d.paidBy)?.name || '')}</strong>.`
}

function renderExpenseModal() {
  const d = draft
  const total = Number(d.total) || 0
  const sum = d.splits.reduce((a, s) => a + (Number(s.value) || 0), 0)
  const valid = d.splitMode === 'percent' ? Math.abs(sum - 100) < 0.02 : Math.abs(sum - total) < 0.02
  const isAdmin = DATA.me.role === 'admin'
  const people = [...DATA.members, ...(DATA.formerMembers || []).filter((m) => d.splits.some((s) => s.memberId === m.id) || d.paidBy === m.id)]
  const each = d.splits.length ? total / d.splits.length : 0
  $('#modalBody').innerHTML = `
    <div class="space-y-3.5">
      <label class="field">
        <span>¿Qué es?</span>
        <input id="expTitle" type="text" value="${esc(d.title)}" placeholder="Ej. Luz, Alquiler, Butano…" />
      </label>
      <div class="field-row">
        <label class="field">
          <span>Cuánto (€)</span>
          <input id="expTotal" type="number" inputmode="decimal" step="0.01" min="0" value="${esc(d.total)}" placeholder="0,00" onchange="expenseTotalChanged()" />
        </label>
        ${d.id ? '' : `
        <label class="field">
          <span>¿Se repite?</span>
          <select id="expRec" onchange="expenseDraftFromForm(); renderExpenseModal()">
            ${d.fixedId ? '' : `<option value="0" ${!d.repeat ? 'selected' : ''}>Una vez</option>`}
            ${Object.entries(EVERY_LABEL).map(([k, v]) => `<option value="${k}" ${Number(d.repeat) === Number(k) ? 'selected' : ''}>${isFull() ? '🔄' : '🔒'} ${v}</option>`).join('')}
          </select>
        </label>`}
      </div>
      ${d.repeat ? `
        <div class="field-row">
          <label class="field"><span>Día del mes</span><input id="expDay" type="number" inputmode="numeric" min="1" max="31" value="${esc(d.day)}" /></label>
          ${d.fixedId ? '' : `<label class="check-field"><input id="expStartNow" type="checkbox" ${d.startNow ? 'checked' : ''} /> <span>Apuntar ya el de este mes</span></label>`}
        </div>
        <p class="hint" style="margin:0;">${d.fixedId ? 'Los cambios valen para los próximos meses; lo ya apuntado no cambia.' : 'Se apuntará solo ese día, con el mismo reparto, y avisará a la casa.'}</p>` : ''}
      ${d.fixedOrigin ? '<p class="hint" style="margin:0;">🔄 Viene de un gasto fijo: este cambio solo afecta a este mes.</p>' : ''}

      <p class="field-label">${d.repeat ? '¿Quién lo paga?' : '¿Quién lo pagó?'}</p>
      <div class="people-picker">
        ${people.map((m) => `<button type="button" class="person-chip ${d.paidBy === m.id ? 'is-active' : ''}" aria-pressed="${d.paidBy === m.id}" onclick="expensePayer('${m.id}')">${avatar(m, 30)}${m.id === DATA.me.id ? 'Yo' : esc(m.name)}</button>`).join('')}
      </div>

      <p class="field-label">¿Entre quiénes se reparte?</p>
      <div class="people-picker">
        ${people.map((m) => { const on = d.splits.some((s) => s.memberId === m.id); return `<button type="button" class="person-chip ${on ? 'is-active' : ''}" aria-pressed="${on}" onclick="expenseToggleMember('${m.id}')">${avatar(m, 30)}${m.id === DATA.me.id ? 'Yo' : esc(m.name)}</button>` }).join('')}
      </div>

      ${d.custom ? `
        <div class="seg-control" style="margin-top:0.4rem;">
          <button type="button" onclick="expenseMode('percent')" class="seg-btn ${d.splitMode === 'percent' ? 'is-active' : ''}">Porcentaje (%)</button>
          <button type="button" onclick="expenseMode('amount')" class="seg-btn ${d.splitMode === 'amount' ? 'is-active' : ''}">Importe (€)</button>
        </div>
        ${d.splits.map((sp) => {
          const m = memberById(sp.memberId)
          const euros = d.splitMode === 'percent' ? (total * sp.value) / 100 : sp.value
          return `
            <div class="split-editor-row is-included">
              <div class="split-editor-left">${avatar(m, 30)}<div><p class="split-name">${esc(m ? m.name : '?')}</p><p class="split-amount">${money(euros)}</p></div></div>
              <div class="split-editor-right"><input type="number" step="0.01" min="0" value="${sp.value}" onchange="expenseSetValue('${sp.memberId}', this.value)" aria-label="Parte de ${esc(m ? m.name : '')}" /><span class="meta-text">${d.splitMode === 'percent' ? '%' : '€'}</span></div>
            </div>`
        }).join('')}
        <div class="sum-banner ${valid ? 'is-ok' : 'is-bad'}">
          <span>Total asignado:</span>
          <span>${d.splitMode === 'percent' ? `${sum.toFixed(1)}% de 100%` : `${money(sum)} de ${money(total)}`}</span>
        </div>
        <button type="button" class="link-btn" onclick="expenseCustom(false)">Volver a partes iguales</button>
      ` : `
        <p class="split-preview">${total > 0 && d.splits.length ? `A partes iguales: <strong>${money(each)}</strong> cada uno. ${debtorsSentence(d)}` : 'Escribe cuánto es y elige quiénes participan.'}</p>
        <button type="button" class="link-btn" onclick="expenseCustom(true)">Ajustar partes (porcentaje o importe distinto)</button>
      `}

      ${isAdmin ? `
        <label class="field" style="margin-top:0.6rem;">
          <span>¿Quién lo ve?</span>
          <select id="expVis"><option value="all" ${d.visibility === 'all' ? 'selected' : ''}>👨‍👩‍👦 Toda la casa</option><option value="selected" ${d.visibility === 'selected' ? 'selected' : ''}>🔒 Solo quienes participan</option></select>
        </label>
      ` : ''}
      <div class="sheet-actions">
        ${d.fixedId && !d.canManage ? '<p class="hint">Solo quien lo creó o un administrador puede cambiarlo.</p>' : `<button onclick="submitExpense()" class="btn-dark">${d.id || d.fixedId ? 'Guardar cambios' : d.repeat ? 'Guardar gasto fijo' : 'Apuntar gasto'}</button>`}
        ${d.id && d.canManage ? `<button onclick="removeExpense('${d.id}')" class="btn-ghost" style="color:var(--rose);">Eliminar gasto</button>` : ''}
        ${d.fixedId && d.canManage ? `<button onclick="removeFixed('${d.fixedId}')" class="btn-ghost" style="color:var(--rose);">Dejar de repetir</button>` : ''}
      </div>
    </div>
  `
}
// Guarda en el borrador lo escrito antes de volver a pintar el formulario.
function expenseDraftFromForm() {
  if (!draft || !document.getElementById('expTitle')) return
  draft.title = $('#expTitle').value
  draft.total = $('#expTotal').value
  if ($('#expRec')) draft.repeat = Number($('#expRec').value) || 0
  if (draft.repeat && !draft.fixedId && !isFull()) { draft.repeat = 0; offerUpgrade('fixed') }
  if ($('#expDay')) draft.day = $('#expDay').value
  if ($('#expStartNow')) draft.startNow = $('#expStartNow').checked
  if ($('#expVis')) draft.visibility = $('#expVis').value
}
function expenseTotalChanged() {
  expenseDraftFromForm()
  if (!draft.custom) draft.splits = makeEqualSplits(draft.splits.map((s) => s.memberId), 'percent', 100)
  renderExpenseModal()
}
function expensePayer(id) {
  expenseDraftFromForm()
  draft.paidBy = draft.paidBy === id ? '' : id
  // Quien paga suele participar: se añade si no estaba.
  if (draft.paidBy && !draft.splits.some((s) => s.memberId === id)) {
    draft.splits.push({ memberId: id, value: 0 })
    if (!draft.custom) { draft.splitMode = 'percent'; draft.splits = makeEqualSplits(draft.splits.map((s) => s.memberId), 'percent', 100) }
  }
  renderExpenseModal()
}
function expenseToggleMember(id) {
  expenseDraftFromForm()
  const idx = draft.splits.findIndex((s) => s.memberId === id)
  if (idx >= 0) { if (draft.splits.length > 1) draft.splits.splice(idx, 1) }
  else draft.splits.push({ memberId: id, value: 0 })
  if (!draft.custom) { draft.splitMode = 'percent'; draft.splits = makeEqualSplits(draft.splits.map((s) => s.memberId), 'percent', 100) }
  renderExpenseModal()
}
function expenseCustom(on) {
  expenseDraftFromForm()
  draft.custom = on
  if (!on) { draft.splitMode = 'percent'; draft.splits = makeEqualSplits(draft.splits.map((s) => s.memberId), 'percent', 100) }
  renderExpenseModal()
}
function expenseSetValue(id, val) { expenseDraftFromForm(); const sp = draft.splits.find((s) => s.memberId === id); if (sp) sp.value = Number(val) || 0; renderExpenseModal() }
function expenseMode(mode) { expenseDraftFromForm(); draft.splitMode = mode; draft.splits = makeEqualSplits(draft.splits.map((s) => s.memberId), mode, draft.total); renderExpenseModal() }

async function submitExpense() {
  expenseDraftFromForm()
  const title = draft.title.trim()
  const total = Math.round((Number(draft.total) || 0) * 100) / 100
  if (!title) return toast('Escribe qué es el gasto.', 'error')
  if (total <= 0) return toast('El importe debe ser mayor que cero.', 'error')
  if (!draft.splits.length) return toast('Elige al menos una persona.', 'error')
  const sum = draft.splits.reduce((a, s) => a + (Number(s.value) || 0), 0)
  const valid = draft.splitMode === 'percent' ? Math.abs(sum - 100) < 0.02 : Math.abs(sum - total) < 0.02
  if (!valid) return toast(draft.splitMode === 'percent' ? 'El reparto debe sumar 100%.' : 'La suma de las partes debe igualar el importe.', 'error')
  const body = {
    title, total, recurring: false, cycleLabel: draft.cycleLabel || '',
    splitMode: draft.splitMode, visibility: draft.visibility, paidBy: draft.paidBy || '',
    splits: draft.splits.map((s) => ({ memberId: s.memberId, value: Number(s.value) || 0 })),
  }
  const day = Math.round(Number(draft.day))
  if (draft.repeat && !(day >= 1 && day <= 31)) return toast('El día del mes va del 1 al 31.', 'error')
  const fixedBody = { ...body, day, everyMonths: draft.repeat, startNow: draft.startNow }
  const editing = Boolean(draft.id || draft.fixedId)
  const done = editing ? 'Cambios guardados.' : draft.repeat ? (draft.startNow ? 'Gasto fijo guardado y apuntado el de este mes.' : 'Gasto fijo guardado.') : 'Gasto apuntado.'
  try {
    if (draft.fixedId) await api('/fixed-expenses/' + draft.fixedId, { method: 'PATCH', body: fixedBody })
    else if (draft.id) await api('/expenses/' + draft.id, { method: 'PATCH', body })
    else if (draft.repeat) await api('/fixed-expenses', { method: 'POST', body: fixedBody })
    else await api('/expenses', { method: 'POST', body })
    closeModal(); await loadData(); toast(done, 'ok')
  } catch (e) { toast(e.message, 'error') }
}

// =========================================================
// 10. FAMILIA Y AJUSTES
// =========================================================
function openSettings() {
  const overlay = $('#settingsOverlay')
  if (overlay.classList.contains('hidden')) focusReturn.settings = document.activeElement
  renderSettings()
  loadReminderPreview()
  overlay.classList.remove('hidden')
  focusSheet(overlay)
}
function closeSettings() {
  $('#settingsOverlay').classList.add('hidden')
  if (focusReturn.settings && document.contains(focusReturn.settings)) focusReturn.settings.focus({ preventScroll: true })
  focusReturn.settings = null
}

// Tocar el fondo oscuro fuera de una hoja la cierra.
document.addEventListener('click', (e) => {
  if (e.target.id === 'modalOverlay') closeModal()
  else if (e.target.id === 'settingsOverlay') closeSettings()
})

function renderSettings() {
  const meData = DATA.me
  const unread = DATA.unread || 0
  const go = (js) => `closeSettings(); ${js}`
  $('#settingsBody').innerHTML = `
    <div class="menu-list profile-menu">
      <button type="button" class="menu-row" onclick="${go("switchTab('agenda')")}"><span>${ic('calendar')}</span><span class="menu-copy">Agenda<small>Planes de la familia</small></span>${ic('chev', 18)}</button>
      <button type="button" class="menu-row" onclick="${go('openWeeklyMenu()')}"><span>${ic('utensils')}</span><span class="menu-copy">Menú semanal<small>${isFull() ? 'Comidas y cenas de la semana' : 'Plan Completo'}</small></span>${ic('chev', 18)}</button>
      <button type="button" class="menu-row" onclick="${go("switchTab('actividad')")}"><span>${ic('clock')}</span><span class="menu-copy">Actividad<small>${unread ? `${unread} novedad${unread === 1 ? '' : 'es'}` : 'Quién hizo qué'}</small></span>${unread ? `<i class="menu-badge">${unread > 9 ? '9+' : unread}</i>` : ic('chev', 18)}</button>
    </div>
    <p class="settings-group-title">Tu perfil y la casa</p>
    <div class="activity-item" style="margin-bottom:0.8rem;">
      ${avatar(meData, 46)}
      <div class="activity-copy">
        <p class="activity-text"><strong>${esc(meData.name)}</strong></p>
        <p class="activity-time">${meData.role === 'admin' ? 'Administrador' : 'Miembro'} · Código ${esc(DATA.household.code)}</p>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;margin-bottom:1rem;">
      <button onclick="openEditProfile()" class="settings-btn settings-btn-secondary">🙂 Nombre y avatar</button>
      <button onclick="openChangePin()" class="settings-btn settings-btn-secondary">🔑 Cambiar PIN</button>
    </div>

    <button type="button" class="plan-banner ${isFull() ? 'is-full' : ''}" onclick="openPlanSheet()">
      <span><strong>${isFull() ? '⭐ Plan Completo' : 'Plan Gratis'}</strong><span class="hint" style="display:block;margin:0;">${isFull() ? 'Todo desbloqueado para toda la casa.' : `Desbloquéalo todo con un pago único de ${esc(planPrice())}.`}</span></span>
      <span class="chev" aria-hidden="true">›</span>
    </button>

    <div class="settings-section">
      <div class="panel-head" style="padding:0;margin-bottom:0.3rem;">
        <p class="panel-title" style="font-size:0.85rem;">Personas en casa</p>
        ${DATA.me.role === 'admin' ? `<button onclick="${!isFull() && DATA.members.length >= (DATA.plans?.free?.memberLimit || 4) ? "offerUpgrade('members')" : 'openAddMember()'}" class="mini-btn">${!isFull() && DATA.members.length >= (DATA.plans?.free?.memberLimit || 4) ? '🔒 ' : ''}+ Añadir persona</button>` : ''}
      </div>
      ${DATA.me.role === 'admin' ? '<p class="hint" style="margin:0 0 0.3rem;">Toca a una persona para editarla, restablecer su PIN o quitarla.</p>' : ''}
      ${DATA.members.map((m) => {
        const canOpen = DATA.me.role === 'admin' && m.id !== DATA.me.id
        const inner = `
          ${avatar(m, 38)}
          <span class="activity-copy">
            <span class="activity-text" style="display:block;"><strong>${esc(m.name)}</strong>${m.id === DATA.me.id ? ' <span class="tag tag--plain">tú</span>' : ''}</span>
            <span class="activity-time" style="display:block;">${m.role === 'admin' ? 'Administrador' : 'Miembro'}${m.mustChangePin ? ' · aún no ha creado su PIN' : ''}</span>
          </span>`
        return canOpen
          ? `<button onclick="openMemberActions('${m.id}')" class="member-line">${inner}<span class="chev" aria-hidden="true">›</span></button>`
          : `<div class="member-line">${inner}</div>`
      }).join('')}
    </div>

    ${DATA.me.role === 'admin' ? `
      <div class="settings-section">
        <p class="panel-title">Categorías y tiendas</p>
        <p class="hint" style="margin:0 0 0.4rem;">Cambia los nombres, añade nuevas o borra las que no uséis.</p>
        <button onclick="openCatalog('shop')" class="btn-ghost">🏷️ Editar categorías y tiendas</button>
      </div>
    ` : ''}

    <div class="settings-section">
      <p class="panel-title">Cambiar de usuario</p>
      <p class="hint" style="margin:0 0 0.4rem;">Para entrar con otro perfil de la casa (te pedirá su PIN).</p>
      <div class="suggestions">
        ${DATA.members.filter((m) => m.id !== DATA.me.id).map((m) => `
          <button onclick="switchProfile('${m.id}')" class="profile" style="font-size:0.72rem;">
            ${avatar(m, 26)}<span class="profile-name">${esc(m.name)}</span>
          </button>
        `).join('') || '<span class="meta-text">No hay otros perfiles en casa.</span>'}
      </div>
    </div>

    <div class="settings-section">
      <p class="panel-title">Invitar a la casa</p>
      <p class="hint" style="margin:0 0 0.4rem;">Comparte el enlace: quien lo abra entra directo a tu casa sin escribir el código.</p>
      <button onclick="shareHouseLink()" class="btn-ghost">📎 Copiar enlace de invitación</button>
    </div>

    <div class="settings-section">
      <p class="panel-title">⏰ Recordatorios</p>
      <p class="hint" style="margin:0 0 0.5rem;">${DATA.me.hasPush
        ? 'Llegan como notificación a este móvil.'
        : 'Para recibirlos, activa antes las notificaciones (más abajo).'}</p>
      <label class="field">
        <span>Cada mañana: lo que toca hoy, lo atrasado y lo urgente de la compra</span>
        <select id="reminderMorning" onchange="saveReminders({ reminderMorning: this.value })">
          <option value="" ${!DATA.me.reminderMorning ? 'selected' : ''}>No enviar</option>
          ${['07:00', '07:30', '08:00', '08:30', '09:00', '09:30', '10:00', '11:00', '12:00'].map((t) => `<option value="${t}" ${DATA.me.reminderMorning === t ? 'selected' : ''}>A las ${t}</option>`).join('')}
        </select>
      </label>
      <div class="toggle-line" style="margin-top:0;">
        <span>A las 20:00, si me quedan tareas mías sin hacer</span>
        <button type="button" class="switch ${DATA.me.reminderEvening ? 'is-on' : ''}" role="switch" aria-checked="${DATA.me.reminderEvening}" aria-label="Aviso de la tarde"
          onclick="saveReminders({ reminderEvening: ${!DATA.me.reminderEvening} })"></button>
      </div>
      <div id="reminderPreview" class="reminder-preview"></div>
      <button onclick="testReminder()" class="btn-ghost" style="margin-top:0.5rem;">Probar ahora en este móvil</button>
    </div>

    <div class="settings-section">
      <p class="panel-title">🎨 Tema</p>
      <div class="seg-control" style="grid-template-columns:repeat(3,1fr);" role="radiogroup" aria-label="Tema de la app">
        ${[['dark', '🌙 Oscuro'], ['light', '☀️ Claro'], ['auto', '📱 Automático']].map(([k, v]) => `<button type="button" role="radio" aria-checked="${themeChoice() === k}" class="seg-btn ${themeChoice() === k ? 'is-active' : ''}" onclick="setTheme('${k}'); renderSettings(); loadReminderPreview()">${v}</button>`).join('')}
      </div>
      <p class="hint" style="margin:0.4rem 0 0;">«Automático» sigue el modo claro u oscuro del móvil. Se guarda en este dispositivo.</p>
    </div>

    <div class="panel">
      <p class="panel-title" style="font-size:0.85rem;">Avisos y app</p>
      <button onclick="togglePush()" class="btn-ghost" style="text-align:left;display:flex;justify-content:space-between;">🔔 Notificaciones push <span id="pushState" class="meta-text">${DATA.me.hasPush ? 'Activadas' : 'Desactivadas'}</span></button>
      <button onclick="installApp()" id="installBtn" class="btn-ghost" style="text-align:left;display:flex;justify-content:space-between;${deferredInstallPrompt ? '' : 'display:none;'}">📲 Instalar en el móvil <span class="meta-text">Añadir a pantalla de inicio</span></button>
      <button onclick="logout()" class="btn-ghost" style="text-align:left;color:var(--rose);">Salir <span class="meta-text">Cerrar mi sesión</span></button>
    </div>
  `
}

// ---- Editar mi perfil (nombre + avatar + color) ----
let profileDraft = null
const AVATAR_CHOICES = ['👨🏻', '👩🏻', '🧑🏻', '👦🏻', '👧🏻', '👴🏻', '👵🏻', '👶🏻', '🧔🏻', '👩🏽', '👨🏿', '🐶', '🐱', '🦊', '🐻', '🐼', '🦁', '🐸', '🦄', '🐧', '🐨', '🐯', '🐰', '🐹', '🌸', '🌻', '⭐', '⚽', '🎮', '🎧', '📚', '🍳', '🚗', '✈️']

function openEditProfile(memberId) {
  const id = memberId || DATA.me.id
  const m = memberById(id) || DATA.me
  profileDraft = {
    id,
    self: id === DATA.me.id,
    name: m.name,
    avatar: m.avatar || '',
    color: m.color || MEMBER_COLORS[0],
  }
  renderProfileModal()
  openModal(id === DATA.me.id ? 'Mi perfil' : 'Editar perfil')
}

function profileDraftFromForm() {
  if (!profileDraft || !document.getElementById('profileName')) return
  profileDraft.name = $('#profileName').value
}

function renderProfileModal() {
  const p = profileDraft
  $('#modalBody').innerHTML = `
    <div class="space-y-4">
      <div class="activity-item" style="margin-bottom:0.5rem;">
        ${avatar(p, 52)}
        <div class="activity-copy">
          <p class="activity-text"><strong>${esc(p.name || 'Sin nombre')}</strong></p>
          <p class="activity-time">Así te verá la familia</p>
        </div>
      </div>
      <label class="field">
        <span>Nombre</span>
        <input id="profileName" type="text" maxlength="40" value="${esc(p.name)}" />
      </label>
      <div class="field">
        <span>Avatar</span>
        <div class="avatar-grid">
          <button type="button" onclick="profileSetAvatar('')" class="avatar-choice initial ${p.avatar === '' ? 'selected' : ''}">ABC</button>
          ${AVATAR_CHOICES.map((emoji) => `<button type="button" onclick="profileSetAvatar('${emoji}')" class="avatar-choice ${p.avatar === emoji ? 'selected' : ''}">${emoji}</button>`).join('')}
        </div>
      </div>
      <div class="field">
        <span>Color</span>
        <div class="color-choices">
          ${MEMBER_COLORS.map((color) => `<button type="button" onclick="profileSetColor('${color}')" class="color-choice ${p.color === color ? 'selected' : ''}" style="background:${color}"></button>`).join('')}
        </div>
      </div>
      <button onclick="submitProfile()" class="btn-dark">Guardar perfil</button>
    </div>
  `
}

function profileSetAvatar(emoji) {
  profileDraftFromForm()
  profileDraft.avatar = emoji
  renderProfileModal()
}
function profileSetColor(color) {
  profileDraftFromForm()
  profileDraft.color = color
  renderProfileModal()
}

async function submitProfile() {
  profileDraftFromForm()
  const name = profileDraft.name.trim()
  if (!name) return toast('Escribe tu nombre.', 'error')
  const body = { name, avatar: profileDraft.avatar, color: profileDraft.color }
  try {
    if (profileDraft.self) await api('/me', { method: 'PATCH', body })
    else await api('/members/' + profileDraft.id, { method: 'PATCH', body })
    closeModal()
    await loadData()
    toast('Perfil actualizado.', 'ok')
  } catch (e) { toast(e.message, 'error') }
}

// ---- Cambiar mi PIN ----
function openChangePin() {
  $('#modalBody').innerHTML = `
    <form onsubmit="event.preventDefault(); submitChangePin()">
      <label class="field"><span>PIN actual</span><input id="pinCurrent" class="pin-field" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="current-password" /></label>
      <label class="field"><span>PIN nuevo (4 dígitos)</span><input id="pinNew" class="pin-field" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="new-password" /></label>
      <label class="field"><span>Repite el PIN nuevo</span><input id="pinRepeat" class="pin-field" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="new-password" /></label>
      <div class="form-actions"><button type="submit" class="btn-dark">Cambiar PIN</button></div>
    </form>
  `
  openModal('Cambiar mi PIN')
  setTimeout(() => $('#pinCurrent')?.focus(), 50)
}

async function submitChangePin() {
  const current = $('#pinCurrent').value.trim()
  const next = $('#pinNew').value.trim()
  if (!/^\d{4}$/.test(current)) return toast('Escribe tu PIN actual (4 dígitos).', 'error')
  if (!/^\d{4}$/.test(next)) return toast('El PIN nuevo debe tener 4 dígitos.', 'error')
  if (next !== $('#pinRepeat').value.trim()) return toast('Los dos PIN nuevos no coinciden.', 'error')
  try {
    await api('/me', { method: 'PATCH', body: { pin: next, currentPin: current } })
    closeModal()
    toast('PIN cambiado.', 'ok')
  } catch (e) { toast(e.message, 'error') }
}

// ---- Mensaje de bienvenida (WhatsApp) ----
// Se usa al añadir a alguien y al restablecer su PIN.
let welcomeInfo = null
function welcomeText() {
  const w = welcomeInfo
  const url = `${location.origin}/?casa=${encodeURIComponent(w.code)}`
  const intro = w.reset
    ? `Hola ${w.name}, he restablecido tu PIN de ${DATA.household.name} en Panel Hogar.`
    : `¡Hola ${w.name}! 👋 Ya tienes acceso a ${DATA.household.name} en Panel Hogar.`
  return `${intro}\n\n🔗 Entra aquí: ${url}\n👤 Tu usuario: ${w.name}\n🔑 Tu PIN inicial: ${w.pin}\n\nLa primera vez que entres te pedirá crear tu propio PIN.`
}
function openWelcome(info) {
  welcomeInfo = info
  $('#modalBody').innerHTML = `
    <p class="hint" style="margin:0 0 0.4rem;">${info.reset ? 'PIN restablecido.' : `${esc(info.name)} ya está en la casa.`} Su PIN inicial es:</p>
    <p class="pin-big">${esc(info.pin)}</p>
    <p class="hint" style="margin:0 0 0.5rem;">Envíale este mensaje para que pueda entrar:</p>
    <p class="welcome-box">${esc(welcomeText())}</p>
    <label class="field"><span>Su número de WhatsApp (opcional, con prefijo, ej. 34600111222)</span>
      <input id="welcomePhone" type="tel" inputmode="tel" placeholder="Si lo dejas vacío, eliges el contacto en WhatsApp" />
    </label>
    <div class="form-actions">
      <button type="button" onclick="sendWelcomeWhatsApp()" class="btn-whatsapp">Enviar por WhatsApp</button>
      <button type="button" onclick="copyWelcome()" class="btn-ghost">Copiar mensaje</button>
    </div>
  `
  openModal(info.reset ? 'Nuevo PIN' : 'Mensaje de bienvenida')
}
function sendWelcomeWhatsApp() {
  const phone = ($('#welcomePhone')?.value || '').replace(/\D/g, '')
  const url = `https://wa.me/${phone}?text=${encodeURIComponent(welcomeText())}`
  window.open(url, '_blank', 'noopener')
}
function copyWelcome() {
  const text = welcomeText()
  const done = () => toast('Mensaje copiado.', 'ok')
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(() => askText('Copia el mensaje', '', { value: text, maxlength: 2000 }, { okLabel: 'Hecho' }))
  else askText('Copia el mensaje', '', { value: text, maxlength: 2000 }, { okLabel: 'Hecho' })
}

function shareHouseLink() {
  const url = `${location.origin}/inicio?casa=${encodeURIComponent(DATA.household.code)}`
  const done = () => toast('Enlace copiado. Compártelo para entrar sin código.', 'ok')
  const fallback = () => { askText('Copia este enlace', '', { value: url, maxlength: 500 }, { okLabel: 'Hecho' }) }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(done).catch(fallback)
  } else {
    fallback()
  }
}

// ---- Categorías y tiendas (solo admin) ----
let catalogTab = 'shop'
function openCatalog(tab) {
  catalogTab = tab || catalogTab
  renderCatalog()
  openModal('Categorías y tiendas')
}
function renderCatalog() {
  const isStores = catalogTab === 'stores'
  const rows = isStores
    ? knownStores().map((name, i) => ({ key: i, label: name, locked: false }))
    : DATA.categories[catalogTab].map((c) => ({ key: c.id, label: c.label, emoji: c.emoji || '', locked: c.slug === 'otros' }))
  $('#modalBody').innerHTML = `
    <div class="seg-control" style="grid-template-columns:repeat(3,1fr);margin-bottom:0.8rem;" role="tablist">
      ${[['shop', 'Compras'], ['task', 'Tareas'], ['stores', 'Tiendas']].map(([k, v]) => `
        <button type="button" role="tab" aria-selected="${catalogTab === k}" onclick="catalogTab='${k}'; renderCatalog()" class="seg-btn ${catalogTab === k ? 'is-active' : ''}">${v}</button>
      `).join('')}
    </div>
    <p class="hint" style="margin:0 0 0.5rem;">${isStores
      ? 'Al renombrar o borrar una tienda se cambia en todos los productos.'
      : 'Toca el icono o el nombre para cambiarlos (el icono admite un emoji). Al borrar una categoría, lo que tenga pasa a «Otros».'}</p>
    <div class="catalog-list">
      ${rows.map((r) => `
        <div class="catalog-row">
          ${isStores ? '' : `<input type="text" class="emoji-input" maxlength="8" value="${esc(r.emoji)}" aria-label="Icono de ${esc(r.label)}"
            onchange="setCategoryEmoji('${r.key}', this.value)" />`}
          <input type="text" maxlength="${isStores ? 60 : 40}" value="${esc(r.label)}" aria-label="Nombre de ${esc(r.label)}"
            onchange="${isStores ? `renameStore(${r.key}, this.value)` : `renameCategory('${r.key}', this.value)`}" />
          ${r.locked ? '<span class="meta-text" style="padding:0 0.6rem;">fija</span>' : `
            <button type="button" class="item-remove" aria-label="Borrar ${esc(r.label)}"
              onclick="${isStores ? `deleteStore(${r.key})` : `deleteCategory('${r.key}')`}">🗑</button>`}
        </div>
      `).join('') || '<p class="empty">Todavía no hay tiendas guardadas.</p>'}
    </div>
    <form class="quick-form" style="margin-top:0.8rem;" onsubmit="event.preventDefault(); addCatalogItem()">
      ${isStores ? '' : '<input id="catalogNewEmoji" class="quick-input emoji-input" type="text" maxlength="8" placeholder="🙂" aria-label="Icono de la nueva categoría" />'}
      <input id="catalogNew" class="quick-input" type="text" maxlength="${isStores ? 60 : 40}" placeholder="${isStores ? 'Nueva tienda. Ej. Lidl' : 'Nueva categoría'}" />
      <button type="submit" class="btn-primary">Añadir</button>
    </form>
  `
}
async function catalogCall(path, method, body, okMsg) {
  try {
    const result = await api(path, { method, body })
    await loadData()
    renderCatalog()
    if (okMsg) toast(okMsg, 'ok')
    return result
  } catch (e) { toast(e.message, 'error'); renderCatalog() }
}
function addCatalogItem() {
  const value = $('#catalogNew').value.trim()
  if (!value) return
  if (catalogTab === 'stores') return catalogCall('/stores', 'POST', { name: value }, 'Tienda añadida.')
  return catalogCall('/categories', 'POST', { kind: catalogTab, label: value, emoji: ($('#catalogNewEmoji')?.value || '').trim() }, 'Categoría añadida.')
}
function setCategoryEmoji(id, emoji) {
  catalogCall('/categories/' + id, 'PATCH', { emoji: emoji.trim() }, 'Icono cambiado.')
}
function renameCategory(id, label) {
  if (!label.trim()) return renderCatalog()
  catalogCall('/categories/' + id, 'PATCH', { label: label.trim() }, 'Nombre cambiado.')
}
async function deleteCategory(id) {
  const c = DATA.categories[catalogTab].find((x) => x.id === id)
  if (!(await askConfirm(`¿Borrar la categoría «${c ? c.label : ''}»? Lo que tenga pasará a «Otros».`, '', { okLabel: 'Sí, seguir' }))) return
  catalogCall('/categories/' + id, 'DELETE', undefined, 'Categoría borrada.')
}
function renameStore(index, to) {
  const from = knownStores()[index]
  if (!from || !to.trim() || to.trim() === from) return renderCatalog()
  catalogCall('/stores', 'PATCH', { from, to: to.trim() }, 'Tienda renombrada.')
}
async function deleteStore(index) {
  const name = knownStores()[index]
  if (!name || !(await askConfirm(`¿Borrar la tienda «${name}»?`, 'Se quitará de todos los productos.', { okLabel: 'Borrar', danger: true }))) return
  if (storeFilter === name) storeFilter = 'all'
  catalogCall('/stores', 'DELETE', { name }, 'Tienda borrada.')
}

// ---- Añadir persona (solo admin) ----
function openAddMember() {
  $('#modalBody').innerHTML = `
    <form onsubmit="event.preventDefault(); submitAddMember()">
      <label class="field"><span>Nombre</span><input id="newMemberName" type="text" maxlength="40" placeholder="Ej. Elena" /></label>
      <label class="field"><span>Rol</span>
        <select id="newMemberRole"><option value="member">Miembro de la familia</option><option value="admin">Administrador</option></select>
      </label>
      <p class="hint" style="margin:0 0 0.4rem;">Se creará un PIN inicial de 4 dígitos. Al entrar por primera vez, la persona tendrá que crear el suyo.</p>
      <div class="form-actions"><button type="submit" class="btn-dark">Añadir a la casa</button></div>
    </form>
  `
  openModal('Añadir persona')
  setTimeout(() => $('#newMemberName')?.focus(), 50)
}

async function submitAddMember() {
  const name = $('#newMemberName').value.trim()
  if (!name) return toast('Escribe el nombre de la persona.', 'error')
  const role = $('#newMemberRole').value
  const color = MEMBER_COLORS[DATA.members.length % MEMBER_COLORS.length]
  try {
    const result = await api('/members', { method: 'POST', body: { name, role, color } })
    await loadData()
    openWelcome({ name: result.name, pin: result.pin, code: result.code })
  } catch (e) { toast(e.message, 'error') }
}

// ---- Acciones sobre una persona (solo admin) ----
function openMemberActions(id) {
  const m = memberById(id)
  if (!m) return
  $('#modalBody').innerHTML = `
    <div class="member-line" style="margin-bottom:0.6rem;">
      ${avatar(m, 46)}
      <span class="activity-copy">
        <span class="activity-text" style="display:block;"><strong>${esc(m.name)}</strong></span>
        <span class="activity-time" style="display:block;">${m.role === 'admin' ? 'Administrador' : 'Miembro'}</span>
      </span>
    </div>
    <div class="action-list">
      <button onclick="openEditProfile('${m.id}')" class="btn-ghost">✏️ Editar nombre y avatar <span class="chev">›</span></button>
      <button onclick="resetMemberPin('${m.id}')" class="btn-ghost">🔑 Restablecer PIN <span class="meta-text">Genera uno nuevo</span></button>
      <button onclick="toggleMemberRole('${m.id}', '${m.role}')" class="btn-ghost">${m.role === 'admin' ? '⭐ Quitar permisos de administrador' : '⭐ Hacer administrador'}</button>
      <button onclick="removeMember('${m.id}')" class="btn-ghost" style="color:var(--rose);">Quitar de la casa</button>
    </div>
  `
  openModal('Persona')
}

async function resetMemberPin(id) {
  const m = memberById(id)
  if (!(await askConfirm(`¿Restablecer el PIN de ${m ? m.name : 'esta persona'}? Se cerrará su sesión y tendrá que entrar con un PIN nuevo.`, '', { okLabel: 'Sí, seguir' }))) return
  try {
    const result = await api('/members/' + id + '/reset-pin', { method: 'POST' })
    await loadData()
    openWelcome({ name: result.name, pin: result.pin, code: result.code, reset: true })
  } catch (e) { toast(e.message, 'error') }
}

async function removeMember(id) {
  const m = memberById(id)
  if (!(await askConfirm(`¿Quitar a ${m ? m.name : 'esta persona'} de la casa?`, '', { okLabel: 'Sí, seguir' }))) return
  try {
    await api('/members/' + id, { method: 'DELETE' })
    closeModal()
    await loadData()
    toast('Persona quitada.', 'ok')
  } catch (e) { toast(e.message, 'error') }
}

async function toggleMemberRole(id, currentRole) {
  try {
    await api('/members/' + id, { method: 'PATCH', body: { role: currentRole === 'admin' ? 'member' : 'admin' } })
    closeModal()
    await loadData()
    toast(currentRole === 'admin' ? 'Ya no es administrador.' : 'Ahora es administrador.', 'ok')
  } catch (e) { toast(e.message, 'error') }
}

// Al salir se muestran los hogares guardados en este dispositivo.
async function logout() {
  closeSettings()
  try { await api('/auth/logout', { method: 'POST' }) } catch { /* ignorar */ }
  clearOfflineData()
  TOKEN = null
  localStorage.removeItem(TOKEN_KEY)
  DATA = null
  if (sse) { sse.close(); sse = null }
  currentTab = 'home'
  history.replaceState({}, '', '/inicio')
  showAuth(savedHouseholds().length ? 'houses' : 'welcome')
}

// =========================================================
// 11. PWA Y PUSH
// =========================================================
function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)))
}

async function subscribePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) { toast('Este navegador no admite notificaciones.', 'error'); return false }
  if (Notification.permission === 'denied') { toast('Los avisos están bloqueados por el navegador.', 'error'); return false }
  try {
    const reg = await navigator.serviceWorker.ready
    const granted = Notification.permission === 'granted' || (await Notification.requestPermission()) === 'granted'
    if (!granted) { toast('Permiso denegado.', 'error'); return false }
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(DATA.vapidPublicKey) })
    await api('/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } })
    await loadData()
    toast('Avisos activados.', 'ok')
    return true
  } catch (e) { toast(e.message || 'No pudimos activar los avisos.', 'error'); return false }
}

// ---- recordatorios ----
async function saveReminders(change) {
  try {
    await api('/me', { method: 'PATCH', body: change })
    await loadData()
    toast(change.reminderMorning === '' ? 'Recordatorio de la mañana desactivado.' : 'Recordatorios guardados.', 'ok')
  } catch (e) { toast(e.message, 'error') }
}

// Muestra cómo sería el recordatorio de mañana con lo que hay ahora.
async function loadReminderPreview() {
  const box = document.getElementById('reminderPreview')
  if (!box) return
  try {
    const { morning } = await api('/reminders/preview')
    box.innerHTML = morning
      ? `<p class="reminder-preview-label">Así llegaría ahora:</p><p class="reminder-preview-title">${esc(morning.title)}</p><p class="reminder-preview-body">${esc(morning.body)}</p>`
      : '<p class="reminder-preview-label">Ahora no tienes nada pendiente: hoy no te llegaría ningún aviso.</p>'
  } catch { box.innerHTML = '' }
}

async function testReminder() {
  try {
    await api('/reminders/test', { method: 'POST' })
    toast('Enviado. Debería llegarte en unos segundos.', 'ok')
  } catch (e) { toast(e.message, 'error') }
}

async function togglePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return toast('Este navegador no admite notificaciones.', 'error')
  if (Notification.permission === 'denied') return toast('Los avisos están bloqueados por el navegador.', 'error')
  try {
    if (DATA.me.hasPush) {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (sub) { await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }); await sub.unsubscribe() }
      toast('Avisos desactivados.', 'ok'); await loadData(); openSettings()
    } else {
      await subscribePush()
      openSettings()
    }
  } catch (e) { toast(e.message || 'No pudimos configurar los avisos.', 'error') }
}

async function installApp() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt()
    await deferredInstallPrompt.userChoice
    deferredInstallPrompt = null
  } else {
    toast('Usa el menú del navegador: «Añadir a pantalla de inicio».', 'error')
  }
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferredInstallPrompt = e
  const btn = $('#installBtn')
  if (btn) btn.classList.remove('hidden')
})

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {})
}

// tiempo real (SSE)
let sse = null
function connectSSE() {
  if (!TOKEN) return
  if (sse) sse.close()
  sse = new EventSource('/api/events?token=' + encodeURIComponent(TOKEN))
  sse.addEventListener('change', () => { if (TOKEN) loadData() })
  sse.addEventListener('error', () => { /* EventSource reintenta solo */ })
}
window.addEventListener('online', () => { if (TOKEN && DATA) flushOutbox().then(() => loadData()) })
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !TOKEN) return
  if (DATA) loadData()
  else init()
})

// =========================================================
// TUTORIAL / ONBOARDING
// =========================================================
const TUTORIAL = [
  { icon: '🏠', title: 'Bienvenido a tu hogar', body: 'Todo en un solo panel: tareas, compras y gastos compartidos. Cada persona marca lo suyo.' },
  { icon: '✅', title: 'Tareas y compras', body: 'Toca para marcar lo hecho o lo comprado. Queda registrado quién lo hizo.' },
  { icon: '🧾', title: 'Gastos a medias', body: 'Reparte facturas por porcentaje o por cantidad fija y marca quién pagó su parte.' },
  { icon: '📲', title: 'Instálala como app', body: 'Añade el panel a la pantalla de inicio para abrirlo sin pasar por el navegador.', action: 'install' },
  { icon: '🔔', title: 'Activa los avisos', body: 'Recibe notificaciones al instante aunque no tengas la app abierta.', action: 'push' },
]
let tutorialIndex = 0

function maybeShowTutorial() {
  if (localStorage.getItem('notehome.onboarded') === '1') return
  openTutorial()
}
function openTutorial() {
  tutorialIndex = 0
  $('#tutorialOverlay').classList.remove('hidden')
  renderTutorial()
}
function renderTutorial() {
  const s = TUTORIAL[tutorialIndex]
  $('#tutorialDots').innerHTML = TUTORIAL.map((_, i) => `<span class="tutorial-dot ${i === tutorialIndex ? 'active' : ''}"></span>`).join('')
  const action = s.action === 'install'
    ? '<button onclick="tutorialInstall()" class="tutorial-btn tutorial-btn-primary" style="width:100%;margin-top:1rem;">📲 Instalar ahora</button>'
    : s.action === 'push'
      ? '<button onclick="tutorialPush()" class="tutorial-btn tutorial-btn-primary" style="width:100%;margin-top:1rem;">🔔 Activar avisos</button>'
      : ''
  $('#tutorialSlide').innerHTML = `
    <div class="tutorial-icon">${s.icon}</div>
    <h2 class="tutorial-title">${s.title}</h2>
    <p class="tutorial-body">${s.body}</p>
    ${action}
  `
  $('#tutorialPrev').hidden = tutorialIndex === 0
  $('#tutorialNext').textContent = tutorialIndex === TUTORIAL.length - 1 ? 'Empezar' : 'Siguiente'
}
function tutorialNext() {
  if (tutorialIndex >= TUTORIAL.length - 1) return finishTutorial()
  tutorialIndex++
  renderTutorial()
}
function tutorialPrev() { if (tutorialIndex > 0) { tutorialIndex--; renderTutorial() } }
function finishTutorial() {
  localStorage.setItem('notehome.onboarded', '1')
  $('#tutorialOverlay').classList.add('hidden')
}
function skipTutorial() { finishTutorial() }
function tutorialInstall() { installApp() }
async function tutorialPush() { await subscribePush() }

// =========================================================
// 12. INICIO
// =========================================================
async function init() {
  if (TOKEN) {
    try {
      DATA = await api('/bootstrap')
      if (DATA.me.mustChangePin) {
        const me = DATA.me
        DATA = null
        return startNewPin(me)
      }
      saveCache()
      renderAll()
      showApp()
      connectSSE()
      maybeShowTutorial()
      if (readOutbox().length) flushOutbox().then(() => loadData())
      afterPaymentReturn()
      return
    } catch {
      // Un 401 ya cerró la sesión dentro de api(). Cualquier otro fallo
      // (sin red, servidor caído) no debe echar a la persona: si hay datos
      // guardados se enseñan; si no, la pantalla «Sin conexión».
      if (!TOKEN) return
      const cached = readCache()
      if (cached && cached.me && !cached.me.mustChangePin) {
        DATA = cached
        renderAll()
        showApp()
        setOffline(true)
        connectSSE()
        return
      }
      showAuth('offline')
      return
    }
  }
  autoResume()
}
window.addEventListener('online', () => { if (TOKEN && !DATA) init() })
init()
