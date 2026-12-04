/* NoteHome · lógica de la app (antes dentro de index.html).
   Script clásico, no módulo: el HTML llama a estas funciones desde onclick. */
// =========================================================
// 1. UTILIDADES
// =========================================================
const $ = (s) => document.querySelector(s)
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const money = (n) => (Number(n) || 0).toFixed(2) + ' €'
const money0 = (n) => Math.round(Number(n) || 0) + ' €'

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
const TAB_PATHS = { home: '/', compras: '/compras', tareas: '/tareas', gastos: '/gastos', actividad: '/actividad' }
function tabFromPath(path) {
  return Object.keys(TAB_PATHS).find((tab) => TAB_PATHS[tab] === path) || 'home'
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
  try { return await apiRequest(path, method, body) } finally { if (method !== 'GET') inflight.delete(key) }
}
async function apiRequest(path, method, body) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (TOKEN) headers['Authorization'] = 'Bearer ' + TOKEN
  let res
  try {
    res = await fetch('/api' + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined })
  } catch {
    throw new Error('Sin conexión con el servidor.')
  }
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = null }
  // Un PIN incorrecto también responde 401, pero no es una sesión caducada.
  if (res.status === 401 && path !== '/auth/login') { doLogoutLocal(); throw new Error('Sesión caducada. Vuelve a entrar.') }
  if (!res.ok) throw new Error((data && data.error) || 'No se pudo completar la acción.')
  return data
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
function forgetHousehold(index) {
  const h = savedHouseholds()[index]
  if (!h) return
  if (!confirm(`¿Quitar «${h.name}» de la lista de este dispositivo? Podrás volver a entrar con su código.`)) return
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
  $('#authPinHead').innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:0.5rem;margin-bottom:0.4rem;">${avatar(m, 64)}<p style="font-weight:800;color:#fff;font-size:1.05rem;">${creating ? `Hola, ${esc(m.name)}` : esc(m.name)}</p></div>`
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
        DATA = await api('/bootstrap')
        renderAll()
      } catch (e) {
        if (!TOKEN) return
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

function renderHeader() {
  $('#houseName').textContent = DATA.household.name
  // En la cabecera solo se ve, arriba a la derecha, la persona logada.
  const meData = DATA.me
  $('#profileBar').innerHTML = `
    <button onclick="openSettings()" class="profile is-me" title="${esc(meData.name)} · Familia y ajustes">
      ${avatar(meData, 28)}
      <span class="profile-name">${esc(meData.name)}</span>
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
  const pendShop = DATA.shopping.filter((i) => i.status === 'pending')
  $('#badge-compras').textContent = pendShop.length
  $('#sub-compras').textContent = pendShop.length ? `${pendShop.length} por comprar` : 'Todo comprado'

  const pendTasks = DATA.tasks.filter((t) => !t.isDone)
  $('#badge-tareas').textContent = pendTasks.length
  $('#sub-tareas').textContent = pendTasks.length ? `${pendTasks.length} pendientes` : 'Todo hecho'

  const myPending = DATA.summary.expensesPending || 0
  $('#badge-gastos').textContent = money0(myPending)
  $('#sub-gastos').textContent = myPending > 0 ? `Tu pendiente: ${money(myPending)}` : 'Estás al día'

  // El número de Actividad son las novedades sin ver, no todo el historial.
  const unread = currentTab === 'actividad' ? 0 : DATA.unread || 0
  $('#badge-actividad').textContent = unread
  $('#badge-actividad').hidden = !unread
  $('#sub-actividad').textContent = unread ? `${unread} novedad${unread === 1 ? '' : 'es'}` : 'Quién hizo qué'

  ;['compras', 'tareas', 'gastos', 'actividad'].forEach((t) => {
    const el = document.getElementById('card-' + t)
    if (!el) return
    if (t === currentTab) el.classList.add('is-active')
    else el.classList.remove('is-active')
  })
  updateFab()
  updateBottomNav()
}

// El botón flotante solo aparece en tareas y facturas; en inicio, compras
// y actividad no aporta nada.
function updateFab() {
  const host = document.getElementById('fabHost')
  if (!host) return
  host.classList.toggle('hidden', !(currentTab === 'tareas' || currentTab === 'gastos'))
}

// Marca el botón activo de la barra inferior según la pantalla y el botón
// de volver del header (solo visible fuera de la pantalla de inicio).
function updateBottomNav() {
  document.querySelectorAll('.bottom-btn[data-tab]').forEach((btn) => {
    const active = btn.dataset.tab === currentTab
    btn.classList.toggle('is-active', active)
    if (active) btn.setAttribute('aria-current', 'page')
    else btn.removeAttribute('aria-current')
  })
  const backBtn = document.getElementById('headerBackBtn')
  if (backBtn) backBtn.hidden = currentTab === 'home'
  const dot = document.getElementById('navActivityDot')
  if (dot) dot.hidden = !(DATA && DATA.unread && currentTab !== 'actividad')
}

function switchTab(tab, { fromHistory = false } = {}) {
  const leavingActivity = currentTab === 'actividad'
  if (!fromHistory && tab !== currentTab) history.pushState({ tab }, '', TAB_PATHS[tab] || '/')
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
    history.pushState({ tab: currentTab }, '', TAB_PATHS[currentTab] || '/')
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
let shopBatchStore = ''    // tienda para todo lo que se va a añadir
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
  const stores = knownStores()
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
      ${stores.length ? `
        <div class="chip-row" role="group" aria-label="Tienda para lo que vas a añadir">
          <span class="chip-row-label">Tienda:</span>
          ${['', ...stores].map((s) => `<button type="button" class="chip-filter ${shopBatchStore === s ? 'is-active' : ''}" onclick="setShopBatchStore(${s ? `knownStores()[${stores.indexOf(s)}]` : "''"})">${s ? esc(s) : 'La de siempre'}</button>`).join('')}
        </div>` : ''}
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
    btn.textContent = n > 1 ? `Añadir ${n}` : 'Añadir'
  }
}
function shopTextChanged(value) {
  shopText = value
  shopDraftCats = {}
  updateShopPreview()
}
function setShopBatchStore(value) { shopBatchStore = value; updateShopPreview() }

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
    ...(shopBatchStore ? { stores: [shopBatchStore] } : {}),
  }))
  await sendShopItems(items)
}

async function sendShopItems(items) {
  try {
    const result = await api('/shopping/bulk', { method: 'POST', body: { items } })
    shopText = ''
    shopDraftCats = {}
    shopBatchStore = ''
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

// ---- lista ----
function shopRow(i) {
  const bought = i.status === 'bought'
  const c = shopCat(i.category)
  const meta = [
    i.priority && !bought ? '<span class="meta-urgent">Urgente</span>' : '',
    shopView === 'store' || bought ? `${c.emoji} ${esc(c.name)}` : '',
    shopView === 'aisle' && !bought ? esc(itemStores(i).join(', ')) : '',
    bought ? `${esc(memberById(i.boughtBy)?.name || 'Alguien')} · ${relTime(i.boughtAt)}` : '',
    i.note && !bought ? esc(i.note) : '',
  ].filter(Boolean).join(' · ')
  return `
    <div class="item-row ${bought ? 'is-bought' : ''}">
      <button type="button" class="shop-check" onclick="${bought ? `undoShopping('${i.id}')` : `toggleShopping('${i.id}')`}" aria-label="${bought ? 'Devolver a la lista' : 'Marcar como comprado'}: ${esc(i.name)}">${bought ? '✓' : ''}</button>
      <button type="button" class="item-main" onclick="openItemSheet('${i.id}')" aria-label="Ver ${esc(i.name)}">
        <span class="item-copy">
          <span class="item-name">${esc(i.name)}</span>
          ${meta ? `<span class="item-meta-line">${meta}</span>` : ''}
        </span>
      </button>
      ${bought ? '' : `
        <span class="qty-stepper" role="group" aria-label="Cantidad de ${esc(i.name)}">
          <button type="button" onclick="shopStep('${i.id}', -1)" aria-label="Menos">−</button>
          <span>${esc(fmtQty(i.qty, i.unit))}</span>
          <button type="button" onclick="shopStep('${i.id}', 1)" aria-label="Más">+</button>
        </span>`}
    </div>`
}

function renderShopping() {
  const pending = filterByStore(DATA.shopping.filter((i) => i.status === 'pending'))
  const bought = filterByStore(DATA.shopping.filter((i) => i.status === 'bought'))
  const stores = knownStores()
  const parsedCount = parseShopText(shopText).length
  const frequent = frequentSuggestions()

  let groups
  if (shopView === 'store') {
    groups = [...stores, ''].map((s) => ({
      title: `<b aria-hidden="true">🏬</b> ${s ? esc(s) : 'Sin tienda'}`,
      items: pending.filter((i) => (s ? itemStores(i)[0] === s : !itemStores(i).length)),
    }))
  } else {
    const cats = DATA.categories?.shop || []
    const known = new Set(cats.map((c) => c.slug))
    groups = cats.map((c) => ({
      title: `<b aria-hidden="true">${esc(c.emoji || '📦')}</b> ${esc(c.label)}`,
      items: pending.filter((i) => (known.has(i.category) ? i.category === c.slug : c.slug === 'otros')),
    }))
  }
  groups = groups.filter((g) => g.items.length)
  groups.forEach((g) => g.items.sort((a, b) => (b.priority - a.priority) || a.name.localeCompare(b.name, 'es')))

  return `
    <section class="panel shop" aria-labelledby="shoppingTitle">
      <h2 class="sr-only" id="shoppingTitle">Lista de la compra</h2>
      <form class="shop-adder" onsubmit="addFromBar(event)" autocomplete="off">
        <div class="quick-form">
          <input id="quickShopInput" type="text" autocomplete="off" enterkeyhint="done" value="${esc(shopText)}" oninput="shopTextChanged(this.value)" placeholder="¿Qué falta? Ej. 2 leche, pan…" class="quick-input" aria-label="Añadir productos" />
          <button id="shopAddBtn" type="submit" class="btn-primary" ${parsedCount ? '' : 'disabled'}>${parsedCount > 1 ? `Añadir ${parsedCount}` : 'Añadir'}</button>
        </div>
        <div id="shopPreview">${shopPreviewHtml()}</div>
      </form>

      ${frequent.length ? `
        <div class="shop-suggest">
          <p class="shop-mini-label">Lo de siempre</p>
          <div class="chip-row">${frequent.map((s, i) => `<button type="button" onclick="addSuggested(${i})" class="suggestion">+ ${esc(s.name)}</button>`).join('')}</div>
        </div>` : ''}

      <div class="shop-bar">
        <div class="seg-pill" role="group" aria-label="Ordenar la lista">
          <button type="button" onclick="setShopView('aisle')" class="${shopView === 'aisle' ? 'is-active' : ''}" aria-pressed="${shopView === 'aisle'}">Por pasillo</button>
          <button type="button" onclick="setShopView('store')" class="${shopView === 'store' ? 'is-active' : ''}" aria-pressed="${shopView === 'store'}">Por tienda</button>
        </div>
        <span class="panel-hint">${pending.length} por comprar</span>
      </div>
      ${stores.length ? `
        <div class="chip-row shop-filters" role="group" aria-label="Filtrar por tienda">
          ${[['all', 'Todas'], ...stores.map((s) => [s, s]), ['__none', 'Sin tienda']].map(([k, v], idx) => `
            <button type="button" class="chip-filter ${storeFilter === k ? 'is-active' : ''}" aria-pressed="${storeFilter === k}"
              onclick="setStoreFilter(${k === 'all' || k === '__none' ? `'${k}'` : `knownStores()[${idx - 1}]`})">${esc(v)}</button>`).join('')}
        </div>` : ''}

      ${groups.length ? groups.map((g) => `
        <div class="group-head">${g.title}<i></i></div>
        ${g.items.map(shopRow).join('')}
      `).join('') : '<p class="empty">No falta nada por comprar 🎉</p>'}

      ${bought.length ? `
        <div class="bought-box">
          <div class="bought-head">
            <p class="section-label">En el carro · ${bought.length}</p>
            <button onclick="clearBought()" class="link-btn">Vaciar</button>
          </div>
          ${bought.map(shopRow).join('')}
        </div>` : ''}
    </section>
  `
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
  if (!confirm(`¿Quitar ${n} producto(s) del carro?`)) return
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
  if (!confirm(`¿Quitar «${item ? item.name : 'este producto'}» de la lista?`)) return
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
  const hour = new Date().getHours()
  const hello = hour < 13 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches'
  const due = DATA.tasks
    .filter((t) => !t.isDone && (t.state === 'overdue' || t.state === 'today'))
    .sort((a, b) => (b.state === 'overdue') - (a.state === 'overdue') || (b.assignedTo === DATA.me.id) - (a.assignedTo === DATA.me.id))
  const urgent = DATA.shopping.filter((i) => i.status === 'pending' && i.priority).length
  const myPending = DATA.summary.expensesPending || 0
  const rows = due.slice(0, 4).map((t) => `
    <div class="today-row">
      <button onclick="handleTaskTap('${t.id}')" class="today-check" aria-label="Completar ${esc(t.title)}"></button>
      <span class="today-copy">
        <span class="today-title">${esc(t.title)}</span>
        <span class="today-meta">${taskMeta(t)}</span>
      </span>
    </div>
  `).join('')
  const more = due.length > 4 ? `<button onclick="switchTab('tareas')" class="today-more">Ver las ${due.length} tareas de hoy ›</button>` : ''
  const extra = [
    urgent ? `<button onclick="switchTab('compras')" class="today-link">🛒 <span>${urgent} ${urgent === 1 ? 'cosa urgente' : 'cosas urgentes'} por comprar</span><b>›</b></button>` : '',
    myPending > 0.004 ? `<button onclick="switchTab('gastos')" class="today-link">💶 <span>Te toca pagar ${money(myPending)}</span><b>›</b></button>` : '',
  ].join('')
  return `
    <p class="today-hello">${hello}, ${esc(DATA.me.name)}</p>
    <p class="today-sub">${due.length || extra ? 'Esto es lo que toca hoy' : 'Todo al día 🎉 No hay nada pendiente para hoy.'}</p>
    ${rows || extra ? `<div class="today-list">${rows}${more}${extra}</div>` : ''}
  `
}

// Línea corta de detalles de una tarea (sustituye a la fila de etiquetas).
function taskMeta(t) {
  const parts = []
  if (t.multiPerDay) parts.push(`🔁 Hoy ${Number(t.completionsToday) || 0} ${Number(t.completionsToday) === 1 ? 'vez' : 'veces'}`)
  else if (!t.isDone && t.dueDate && t.state === 'overdue') parts.push(`<span class="meta-late">Atrasada · ${esc(shortDate(t.dueDate))}</span>`)
  else if (!t.isDone && t.dueDate && t.state === 'upcoming') parts.push(esc(shortDate(t.dueDate)))
  if (t.recurrence !== 'none') parts.push(esc(REC_LABEL[t.recurrence] || t.recurrence) + (t.recurrence === 'weekly' && Number.isInteger(t.weekday) && t.weekday >= 0 ? ' (' + WEEKDAYS[t.weekday].toLowerCase() + ')' : ''))
  if (t.assignedTo) parts.push(t.assignedTo === DATA.me.id ? '👤 Tú' : '👤 ' + esc((memberById(t.assignedTo) || {}).name || 'Asignada'))
  if (t.visibility === 'selected') parts.push('🔒 Privada')
  if (t.isDone) {
    const who = memberById(t.completedBy)
    if (who) parts.push(`Hecha por ${esc(who.name)} · ${relTime(t.completedAt)}`)
  }
  return parts.join(' · ')
}

let taskFilter = 'all'
function setTaskFilter(value) { taskFilter = value; renderView() }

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
        <h2 class="panel-title" id="tasksTitle">Tareas</h2>
        <div class="filter-chips" role="group" aria-label="Filtrar tareas">
          <button onclick="setTaskFilter('all')" class="chip-filter ${taskFilter === 'all' ? 'is-active' : ''}" aria-pressed="${taskFilter === 'all'}">Todas</button>
          <button onclick="setTaskFilter('mine')" class="chip-filter ${taskFilter === 'mine' ? 'is-active' : ''}" aria-pressed="${taskFilter === 'mine'}">Mías${mineCount ? ` (${mineCount})` : ''}</button>
        </div>
      </div>
      ${pending.length === 0 ? `<p class="empty">${taskFilter === 'mine' ? 'No tienes tareas asignadas pendientes 👏' : 'No hay tareas pendientes 👏'}</p>` : ''}
      ${groups.map((g) => `
        <p class="section-label ${g.late ? 'is-late' : ''}">${g.label} · ${g.items.length}</p>
        ${g.items.map((t) => taskRow(t)).join('')}
      `).join('')}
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

function handleTaskTap(id) {
  const t = DATA.tasks.find((x) => x.id === id)
  if (!t) return
  if (t.isDone) {
    if (DATA.me.role !== 'admin' && t.completedBy !== DATA.me.id) {
      return toast('Solo quien la completó puede reabrirla.', 'error')
    }
    if (!confirm(`¿Marcar «${t.title}» como pendiente otra vez?`)) return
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
function euroFor(exp, split) { return exp.splitMode === 'percent' ? (exp.total * split.value) / 100 : split.value }

function renderExpenses() {
  const list = DATA.expenses
  const myPending = DATA.summary.expensesPending || 0
  const housePending = list.reduce((sum, exp) => sum + exp.splits.filter((sp) => !sp.paid).reduce((a, sp) => a + euroFor(exp, sp), 0), 0)
  return `
    <section aria-labelledby="expensesTitle">
      <div class="panel-head">
        <h2 class="panel-title" id="expensesTitle">Gastos compartidos</h2>
        <span class="panel-hint">Añade uno con ＋</span>
      </div>
      ${list.length ? `
        <div class="money-summary">
          <div class="${myPending > 0.004 ? 'is-due' : 'is-ok'}"><span>Te toca pagar</span><strong>${money(myPending)}</strong></div>
          <div><span>Falta en toda la casa</span><strong>${money(housePending)}</strong></div>
        </div>
      ` : ''}
      ${list.length === 0 ? '<div class="panel"><p class="empty">No hay gastos registrados</p></div>' : list.map((exp) => expenseCard(exp)).join('')}
    </section>
  `
}

function expenseCard(exp) {
  const allPaid = exp.allPaid
  return `
    <article class="expense-card ${allPaid ? 'is-complete' : ''}">
      <div class="expense-head">
        <div>
          <div class="expense-meta">
            <span class="tag ${exp.recurring ? 'tag--urgent' : 'tag--plain'}">${exp.recurring ? '🔄 Se repite' : 'Una vez'}</span>
            ${exp.visibility === 'selected' ? '<span class="tag tag--private">🔒 Privado</span>' : ''}
            ${allPaid ? '<span class="tag tag--repeat">✓ Todo pagado</span>' : ''}
          </div>
          <h3 class="expense-title">${esc(exp.title)}</h3>
          ${exp.recurring && exp.cycleLabel ? `<p class="expense-cycle">${esc(exp.cycleLabel)}</p>` : ''}
        </div>
        <div class="expense-right">
          <p class="expense-total">${money(exp.total)}</p>
          ${exp.canManage ? `
            <div class="expense-actions">
              <button onclick="openExpenseModal('${exp.id}')" class="mini-btn">✎ Editar</button>
              <button onclick="removeExpense('${exp.id}')" class="mini-btn is-danger" aria-label="Eliminar ${esc(exp.title)}">✕</button>
            </div>
          ` : ''}
        </div>
      </div>

      ${allPaid ? '<details class="paid-details"><summary>Ver quién pagó</summary>' : ''}
      ${exp.splits.map((sp) => {
        const m = memberById(sp.memberId)
        const euros = euroFor(exp, sp)
        const canPay = sp.memberId === DATA.me.id || DATA.me.role === 'admin'
        return `
          <div class="split-row ${sp.paid ? 'is-paid' : ''}">
            <div class="split-person">
              ${avatar(m, 30)}
              <div>
                <p class="split-name">${esc(m ? m.name : '?')} ${sp.memberId === DATA.me.id ? '<span class="tag tag--plain">tú</span>' : ''} ${exp.splitMode === 'percent' ? `<span class="meta-text">(${sp.value}%)</span>` : ''}</p>
                <p class="split-amount">${money(euros)}${sp.paid && sp.paidAt ? ` · ${relTime(sp.paidAt)}` : ''}</p>
              </div>
            </div>
            ${canPay ? `
              <button onclick="toggleExpensePaid('${exp.id}', '${sp.memberId}', ${!sp.paid})" class="paid-btn ${sp.paid ? 'is-paid' : ''}">${sp.paid ? '✓ Pagado' : 'Marcar pagado'}</button>
            ` : `<span class="meta-text">${sp.paid ? '✓ Pagado' : 'Pendiente'}</span>`}
          </div>
        `
      }).join('')}
      ${allPaid ? '</details>' : ''}

      ${exp.recurring && exp.canManage ? `
        <div class="cycle-bar">
          <span>¿Llegó el recibo del nuevo periodo?</span>
          <button onclick="renewExpenseCycle('${exp.id}')" class="cycle-btn">↻ Nuevo ciclo / mes</button>
        </div>
      ` : ''}
    </article>
  `
}

async function toggleExpensePaid(expId, memberId, paid) {
  try { await api('/expenses/' + expId + '/paid', { method: 'POST', body: { memberId, paid } }); await loadData() } catch (err) { toast(err.message, 'error') }
}
async function renewExpenseCycle(expId) {
  const exp = DATA.expenses.find((x) => x.id === expId)
  const label = prompt(
    `Se pondrán todas las partes de «${exp ? exp.title : 'este gasto'}» como pendientes. Lo pagado queda guardado en Actividad.\n\nNombre del nuevo periodo (opcional):`,
    exp && exp.cycleLabel ? exp.cycleLabel : '',
  )
  if (label === null) return
  try {
    await api('/expenses/' + expId + '/cycle', { method: 'POST', body: { cycleLabel: label.trim() } })
    await loadData()
    toast('Nuevo periodo iniciado.', 'ok')
  } catch (err) { toast(err.message, 'error') }
}
async function removeExpense(expId) {
  if (!confirm('¿Eliminar este gasto?')) return
  try { await api('/expenses/' + expId, { method: 'DELETE' }); await loadData() } catch (err) { toast(err.message, 'error') }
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
  const type = forcedType || (currentTab === 'gastos' ? 'expense' : 'task')
  if (type === 'expense') return openExpenseModal()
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
  if ($('#taskAssigned')) draft.assignedTo = $('#taskAssigned').value
  if ($('#taskAllowNotes')) draft.allowNotes = $('#taskAllowNotes').checked
  if ($('#taskMultiPerDay')) draft.multiPerDay = $('#taskMultiPerDay').checked
  draft.noteOptions = [...noteOptionsDraft]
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
      }
    : {
        title: '', notes: '', category: CAT_LABEL.casa ? 'casa' : 'otros', visibility: 'all', recurrence: 'none',
        intervalDays: 1, weekday: -1, dueDate: DATA.today, assignedTo: '', memberIds: [],
        allowNotes: false, multiPerDay: false, noteOptions: [],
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
      </div>
      <label class="field">
        <span>¿Quién la hace?</span>
        <select id="taskAssigned">
          <option value="">👨‍👩‍👦 Toda la casa (sin asignar)</option>
          ${DATA.members.map((m) => `<option value="${m.id}" ${d.assignedTo === m.id ? 'selected' : ''}>${esc(m.name)}${m.id === DATA.me.id ? ' (tú)' : ''}</option>`).join('')}
        </select>
      </label>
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
  if (!confirm(`¿Eliminar «${t ? t.title : 'esta tarea'}»?`)) return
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
    assignedTo: draft.assignedTo || null,
    allowNotes: Boolean(draft.allowNotes),
    multiPerDay: Boolean(draft.multiPerDay),
    noteOptions: draft.allowNotes ? noteOptionsDraft : [],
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
function openExpenseModal(expId) {
  const exp = expId ? DATA.expenses.find((x) => x.id === expId) : null
  if (exp) {
    draft = { id: exp.id, title: exp.title, total: exp.total, recurring: exp.recurring, cycleLabel: exp.cycleLabel || '', splitMode: exp.splitMode, visibility: exp.visibility, splits: exp.splits.map((s) => ({ memberId: s.memberId, value: s.value })) }
  } else {
    const ids = DATA.members.map((m) => m.id)
    draft = { title: '', total: 100, recurring: true, cycleLabel: '', splitMode: 'percent', visibility: 'all', splits: makeEqualSplits(ids, 'percent', 100) }
  }
  renderExpenseModal()
  openModal(exp ? 'Editar Gasto' : 'Nuevo Gasto Compartido')
}

function makeEqualSplits(ids, mode, total) {
  const n = ids.length
  if (!n) return []
  const target = mode === 'percent' ? 100 : total
  const base = Math.floor((target / n) * 100) / 100
  const rem = Math.round((target - base * n) * 100) / 100
  return ids.map((id, i) => ({ memberId: id, value: Number((base + (i === 0 ? rem : 0)).toFixed(2)) }))
}

function renderExpenseModal() {
  const d = draft
  const sum = d.splits.reduce((a, s) => a + (Number(s.value) || 0), 0)
  const valid = d.splitMode === 'percent' ? Math.abs(sum - 100) < 0.02 : Math.abs(sum - d.total) < 0.02
  const isAdmin = DATA.me.role === 'admin'
  $('#modalBody').innerHTML = `
    <div class="space-y-3.5">
      <label class="field">
        <span>Concepto</span>
        <input id="expTitle" type="text" value="${esc(d.title)}" placeholder="Ej. Alquiler, Luz, Agua…" />
      </label>
      <div class="field-row">
        <label class="field">
          <span>Importe Total (€)</span>
          <input id="expTotal" type="number" inputmode="decimal" step="0.01" min="0" value="${d.total}" onchange="expenseTotalChanged()" />
        </label>
        <label class="field">
          <span>Frecuencia</span>
          <select id="expRec"><option value="true" ${d.recurring ? 'selected' : ''}>🔄 Se repite (cada mes, bimestre…)</option><option value="false" ${!d.recurring ? 'selected' : ''}>Una vez</option></select>
        </label>
      </div>
      <div>
        <div class="panel-head" style="margin-bottom:0.35rem;">
          <span style="color:var(--muted);font-size:0.68rem;font-weight:800;">Dividir por:</span>
          <button type="button" onclick="expenseEqual()" class="link-btn">⚖️ Repartir equitativo</button>
        </div>
        <div class="seg-control">
          <button type="button" onclick="expenseMode('percent')" class="seg-btn ${d.splitMode === 'percent' ? 'is-active' : ''}">Porcentaje (%)</button>
          <button type="button" onclick="expenseMode('amount')" class="seg-btn ${d.splitMode === 'amount' ? 'is-active' : ''}">Cantidad fija (€)</button>
        </div>
      </div>
      <div>
        <p class="field" style="margin-bottom:0.4rem;"><span>¿Quiénes participan?</span></p>
        ${[...DATA.members, ...(DATA.formerMembers || []).filter((m) => d.splits.some((s) => s.memberId === m.id))].map((m) => {
          const sp = d.splits.find((s) => s.memberId === m.id)
          const on = !!sp
          const euros = on ? (d.splitMode === 'percent' ? (d.total * sp.value) / 100 : sp.value) : 0
          return `
            <div class="split-editor-row ${on ? 'is-included' : ''}">
              <label class="split-editor-left">
                <input type="checkbox" ${on ? 'checked' : ''} onchange="expenseToggleMember('${m.id}')" />
                ${avatar(m, 30)}
                <div><p class="split-name">${esc(m.name)}</p>${on ? `<p class="split-amount">${money(euros)}</p>` : '<p class="meta-text">No participa</p>'}</div>
              </label>
              ${on ? `<div class="split-editor-right"><input type="number" step="0.01" min="0" value="${sp.value}" onchange="expenseSetValue('${m.id}', this.value)" /><span class="meta-text">${d.splitMode === 'percent' ? '%' : '€'}</span></div>` : ''}
            </div>
          `
        }).join('')}
      </div>
      <div class="sum-banner ${valid ? 'is-ok' : 'is-bad'}">
        <span>Total asignado:</span>
        <span>${d.splitMode === 'percent' ? `${sum.toFixed(1)}% de 100%` : `${money(sum)} de ${money(d.total)}`}</span>
      </div>
      ${isAdmin ? `
        <label class="field">
          <span>Visibilidad</span>
          <select id="expVis"><option value="all" ${d.visibility === 'all' ? 'selected' : ''}>👨‍👩‍👦 Visible para todos</option><option value="selected" ${d.visibility === 'selected' ? 'selected' : ''}>🔒 Solo quienes participan</option></select>
        </label>
      ` : ''}
      <div class="sheet-actions">
        <button onclick="submitExpense()" class="btn-dark">${d.id ? 'Guardar cambios' : 'Crear gasto'}</button>
      </div>
    </div>
  `
}
// Guarda en el borrador lo escrito antes de volver a pintar el formulario
// (al cambiar participantes, cantidades o el modo de reparto).
function expenseDraftFromForm() {
  if (!draft || !document.getElementById('expTitle')) return
  draft.title = $('#expTitle').value
  draft.total = Number($('#expTotal').value) || 0
  draft.recurring = $('#expRec').value === 'true'
  if ($('#expVis')) draft.visibility = $('#expVis').value
}
function expenseTotalChanged() { expenseDraftFromForm(); renderExpenseModal() }
function expenseToggleMember(id) {
  expenseDraftFromForm()
  const idx = draft.splits.findIndex((s) => s.memberId === id)
  if (idx >= 0) { if (draft.splits.length > 1) draft.splits.splice(idx, 1) }
  else draft.splits.push({ memberId: id, value: 0 })
  renderExpenseModal()
}
function expenseSetValue(id, val) { expenseDraftFromForm(); const sp = draft.splits.find((s) => s.memberId === id); if (sp) sp.value = Number(val) || 0; renderExpenseModal() }
function expenseMode(mode) { expenseDraftFromForm(); draft.splitMode = mode; draft.splits = makeEqualSplits(draft.splits.map((s) => s.memberId), mode, draft.total); renderExpenseModal() }
function expenseEqual() { expenseDraftFromForm(); draft.splits = makeEqualSplits(draft.splits.map((s) => s.memberId), draft.splitMode, draft.total); renderExpenseModal() }

async function submitExpense() {
  const title = $('#expTitle').value.trim()
  const total = Number($('#expTotal').value) || 0
  if (!title) return toast('Ponle un concepto.', 'error')
  if (total <= 0) return toast('El importe debe ser mayor que cero.', 'error')
  if (!draft.splits.length) return toast('Elige al menos una persona.', 'error')
  const sum = draft.splits.reduce((a, s) => a + (Number(s.value) || 0), 0)
  const valid = draft.splitMode === 'percent' ? Math.abs(sum - 100) < 0.02 : Math.abs(sum - total) < 0.02
  if (!valid) return toast(draft.splitMode === 'percent' ? 'El reparto debe sumar 100%.' : 'La suma debe igualar el importe.', 'error')
  const body = { title, total, recurring: $('#expRec').value === 'true', cycleLabel: $('#expRec').value === 'true' ? (draft.cycleLabel && draft.cycleLabel !== 'Eventual' ? draft.cycleLabel : 'Mes actual') : 'Eventual', splitMode: draft.splitMode, visibility: $('#expVis') ? $('#expVis').value : draft.visibility, splits: draft.splits.map((s) => ({ memberId: s.memberId, value: Number(s.value) || 0 })) }
  const editing = Boolean(draft.id)
  try {
    if (editing) await api('/expenses/' + draft.id, { method: 'PATCH', body })
    else await api('/expenses', { method: 'POST', body })
    closeModal(); await loadData(); toast(editing ? 'Gasto actualizado.' : 'Gasto creado.', 'ok')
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
  $('#settingsBody').innerHTML = `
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

    <div class="settings-section">
      <div class="panel-head" style="padding:0;margin-bottom:0.3rem;">
        <p class="panel-title" style="font-size:0.85rem;">Personas en casa</p>
        ${DATA.me.role === 'admin' ? '<button onclick="openAddMember()" class="mini-btn">+ Añadir persona</button>' : ''}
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
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(() => prompt('Copia el mensaje:', text))
  else prompt('Copia el mensaje:', text)
}

function shareHouseLink() {
  const url = `${location.origin}/?casa=${encodeURIComponent(DATA.household.code)}`
  const done = () => toast('Enlace copiado. Compártelo para entrar sin código.', 'ok')
  const fallback = () => { prompt('Copia este enlace:', url) }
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
function deleteCategory(id) {
  const c = DATA.categories[catalogTab].find((x) => x.id === id)
  if (!confirm(`¿Borrar la categoría «${c ? c.label : ''}»? Lo que tenga pasará a «Otros».`)) return
  catalogCall('/categories/' + id, 'DELETE', undefined, 'Categoría borrada.')
}
function renameStore(index, to) {
  const from = knownStores()[index]
  if (!from || !to.trim() || to.trim() === from) return renderCatalog()
  catalogCall('/stores', 'PATCH', { from, to: to.trim() }, 'Tienda renombrada.')
}
function deleteStore(index) {
  const name = knownStores()[index]
  if (!name || !confirm(`¿Borrar la tienda «${name}»? Se quitará de todos los productos.`)) return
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
  if (!confirm(`¿Restablecer el PIN de ${m ? m.name : 'esta persona'}? Se cerrará su sesión y tendrá que entrar con un PIN nuevo.`)) return
  try {
    const result = await api('/members/' + id + '/reset-pin', { method: 'POST' })
    await loadData()
    openWelcome({ name: result.name, pin: result.pin, code: result.code, reset: true })
  } catch (e) { toast(e.message, 'error') }
}

async function removeMember(id) {
  const m = memberById(id)
  if (!confirm(`¿Quitar a ${m ? m.name : 'esta persona'} de la casa?`)) return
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
  TOKEN = null
  localStorage.removeItem(TOKEN_KEY)
  DATA = null
  if (sse) { sse.close(); sse = null }
  currentTab = 'home'
  history.replaceState({}, '', '/')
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
window.addEventListener('online', () => { if (TOKEN && DATA) loadData() })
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
      renderAll()
      showApp()
      connectSSE()
      maybeShowTutorial()
      return
    } catch {
      // Un 401 ya cerró la sesión dentro de api(). Cualquier otro fallo
      // (sin red, servidor caído) no debe echar a la persona.
      if (TOKEN) showAuth('offline')
      return
    }
  }
  autoResume()
}
window.addEventListener('online', () => { if (TOKEN && !DATA) init() })
init()
