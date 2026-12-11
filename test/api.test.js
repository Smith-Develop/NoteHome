// Pruebas de la API con el servidor real y una base de datos temporal
// (la casa de demostración CASA-DEMO, PIN 1234).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

const PORT = 3200 + Math.floor(Math.random() * 500)
const BASE = `http://127.0.0.1:${PORT}/api`
let server

async function call(pathname, { method = 'GET', body, token } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = 'Bearer ' + token
  const res = await fetch(BASE + pathname, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined })
  return { status: res.status, data: await res.json().catch(() => null) }
}

const login = (memberId, pin = '1234') => call('/auth/login', { method: 'POST', body: { code: 'CASA-DEMO', memberId, pin } })

before(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'notehome-api-'))
  server = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: dataDir, TZ: 'Europe/Madrid', SUPERADMIN_USER: 'root', SUPERADMIN_PASSWORD: 'clave-de-prueba', STRIPE_WEBHOOK_SECRET: 'whsec_prueba', PRICES_IMPORT: 'off' },
    stdio: 'ignore',
  })
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(BASE + '/health')).ok) return
    } catch { /* aún arrancando */ }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('El servidor no arrancó')
})

after(() => server?.kill())

test('entrar con el PIN correcto y rechazar uno incorrecto', async () => {
  assert.equal((await login('m_papa')).status, 200)
  const bad = await login('m_mama', '0000')
  assert.equal(bad.status, 401)
})

test('bloquea el perfil tras 5 PIN incorrectos', async () => {
  for (let i = 0; i < 5; i++) await login('m_abuela', '000' + i)
  const locked = await login('m_abuela', '1234')
  assert.equal(locked.status, 429)
})

test('solo se aceptan PIN de 4 dígitos', async () => {
  const { data } = await login('m_papa')
  const res = await call('/me', { method: 'PATCH', token: data.token, body: { pin: '12345', currentPin: '1234' } })
  assert.equal(res.status, 400)
})

test('persona nueva: PIN inicial, obligada a crear el suyo', async () => {
  const admin = (await login('m_papa')).data.token
  const created = await call('/members', { method: 'POST', token: admin, body: { name: 'Prueba' } })
  assert.equal(created.status, 201)
  assert.match(created.data.pin, /^\d{4}$/)

  const first = await login(created.data.id, created.data.pin)
  assert.equal(first.data.member.mustChangePin, true)
  const token = first.data.token
  assert.equal((await call('/shopping', { method: 'POST', token, body: { name: 'Pan' } })).status, 403)
  assert.equal((await call('/me', { method: 'PATCH', token, body: { pin: created.data.pin } })).status, 400)
  assert.equal((await call('/me', { method: 'PATCH', token, body: { pin: '4826' } })).status, 200)
  assert.equal((await call('/shopping', { method: 'POST', token, body: { name: 'Pan de molde' } })).status, 201)

  const reset = await call(`/members/${created.data.id}/reset-pin`, { method: 'POST', token: admin })
  assert.equal(reset.status, 200)
  assert.equal((await call('/bootstrap', { token })).status, 401, 'restablecer cierra sus sesiones')
})

test('editar un gasto conserva quién ya pagó', async () => {
  const token = (await login('m_papa')).data.token
  const before = (await call('/bootstrap', { token })).data.expenses.find((e) => e.id === 'e_alquiler')
  const paidBefore = before.splits.filter((s) => s.paid).map((s) => s.memberId)
  assert.ok(paidBefore.length > 0)
  const body = {
    title: before.title + ' (editado)',
    total: before.total,
    recurring: before.recurring,
    cycleLabel: before.cycleLabel,
    splitMode: before.splitMode,
    visibility: before.visibility,
    splits: before.splits.map((s) => ({ memberId: s.memberId, value: s.value })),
  }
  assert.equal((await call('/expenses/e_alquiler', { method: 'PATCH', token, body })).status, 200)
  const after = (await call('/bootstrap', { token })).data.expenses.find((e) => e.id === 'e_alquiler')
  assert.deepEqual(after.splits.filter((s) => s.paid).map((s) => s.memberId), paidBefore)
})

test('el reparto por porcentaje debe sumar 100', async () => {
  const token = (await login('m_papa')).data.token
  const res = await call('/expenses', {
    method: 'POST',
    token,
    body: { title: 'Internet', total: 30, splitMode: 'percent', splits: [{ memberId: 'm_papa', value: 60 }, { memberId: 'm_mama', value: 30 }] },
  })
  assert.equal(res.status, 400)
})

test('no permite el mismo producto dos veces, aunque cambien mayúsculas y tildes', async () => {
  const token = (await login('m_papa')).data.token
  assert.equal((await call('/shopping', { method: 'POST', token, body: { name: 'Piña' } })).status, 201)
  assert.equal((await call('/shopping', { method: 'POST', token, body: { name: 'PIÑA' } })).status, 409)
})

test('categorías y tiendas: solo los admin las cambian', async () => {
  const admin = (await login('m_papa')).data.token
  const member = (await login('m_sofia')).data.token
  assert.equal((await call('/categories', { method: 'POST', token: member, body: { kind: 'shop', label: 'X' } })).status, 403)

  const add = await call('/categories', { method: 'POST', token: admin, body: { kind: 'shop', label: 'Fiestas', emoji: '🎉' } })
  assert.equal(add.status, 201)
  const boot = (await call('/bootstrap', { token: admin })).data
  assert.ok(boot.categories.shop.some((c) => c.label === 'Fiestas' && c.emoji === '🎉'))
  const otros = boot.categories.shop.find((c) => c.slug === 'otros')
  assert.equal((await call('/categories/' + otros.id, { method: 'DELETE', token: admin })).status, 400)

  assert.equal((await call('/stores', { method: 'PATCH', token: admin, body: { from: 'Mercadona', to: 'Merca' } })).status, 200)
  const after = (await call('/bootstrap', { token: admin })).data
  assert.ok(after.stores.includes('Merca'))
  assert.ok(!after.stores.includes('Mercadona'))
})

async function adminCall(pathname, { method = 'GET', body, token } = {}) {
  return call('/admin' + pathname, { method, body, token })
}

test('superadmin: copia diaria, copia manual y descarga', async () => {
  const login = await adminCall('/login', { method: 'POST', body: { user: 'root', password: 'clave-de-prueba' } })
  assert.equal(login.status, 200)
  const token = login.data.token
  const list = await adminCall('/backups', { token })
  assert.ok(list.data.backups.length > 0, 'se crea una copia al arrancar')
  const made = await adminCall('/backups', { method: 'POST', token })
  assert.equal(made.status, 201)
  const res = await fetch(`${BASE}/admin/backups/${made.data.name}`, { headers: { Authorization: 'Bearer ' + token } })
  assert.equal(res.status, 200)
  assert.ok((await res.arrayBuffer()).byteLength > 1000)
  assert.equal((await fetch(`${BASE}/admin/backups/..%2Fnotehome.db`, { headers: { Authorization: 'Bearer ' + token } })).status, 400)
})

test('superadmin: borrar una casa exige su código y guarda copia antes', async () => {
  const token = (await adminCall('/login', { method: 'POST', body: { user: 'root', password: 'clave-de-prueba' } })).data.token
  const created = await adminCall('/households', { method: 'POST', token, body: { name: 'Casa prueba', memberName: 'Ana' } })
  assert.equal(created.status, 201)
  assert.match(created.data.pin, /^\d{4}$/)
  const id = created.data.id
  assert.equal((await adminCall('/households/' + id, { method: 'DELETE', token, body: { confirmCode: 'NOPE' } })).status, 400)
  const removed = await adminCall('/households/' + id, { method: 'DELETE', token, body: { confirmCode: created.data.code } })
  assert.equal(removed.status, 200)
  assert.match(removed.data.backup, /antes-de-borrar\.db$/)
})

test('límite al crear hogares desde la misma conexión', async () => {
  const statuses = []
  for (let i = 0; i < 6; i++) {
    statuses.push((await call('/setup', { method: 'POST', body: { householdName: 'Casa ' + i, name: 'Yo', pin: '4826' } })).status)
  }
  assert.deepEqual(statuses.slice(0, 5), [201, 201, 201, 201, 201])
  assert.equal(statuses[5], 429)
})

test('compra: categoría automática, cantidad con unidad y memoria del hogar', async () => {
  const token = (await login('m_papa')).data.token
  const added = await call('/shopping/bulk', {
    method: 'POST',
    token,
    body: { items: [{ name: 'Lejía', qty: 2, unit: 'ud' }, { name: 'Pechuga de pollo', qty: 500, unit: 'g' }, { name: 'Globos de colores' }] },
  })
  assert.equal(added.status, 201)
  let shop = (await call('/bootstrap', { token })).data.shopping
  const lejia = shop.find((i) => i.name === 'Lejía')
  assert.equal(lejia.category, 'limpieza')
  assert.equal(lejia.qty, 2)
  assert.equal(shop.find((i) => i.name === 'Pechuga de pollo').quantity, '500 g')
  const globos = shop.find((i) => i.name === 'Globos de colores')
  assert.equal(globos.category, 'otros')

  // Se corrige la categoría y la tienda: la próxima vez se recuerda.
  assert.equal((await call('/shopping/' + globos.id, { method: 'PATCH', token, body: { category: 'despensa', stores: ['Día'] } })).status, 200)
  await call('/shopping/' + globos.id, { method: 'DELETE', token })
  await call('/shopping', { method: 'POST', token, body: { name: 'globos de colores' } })
  shop = (await call('/bootstrap', { token })).data.shopping
  const again = shop.find((i) => i.name === 'globos de colores')
  assert.equal(again.category, 'despensa')
  assert.deepEqual(again.stores, ['Día'])
})

test('compra: la cantidad antigua en texto se sigue entendiendo', async () => {
  const token = (await login('m_papa')).data.token
  await call('/shopping', { method: 'POST', token, body: { name: 'Aceite de girasol', quantity: '2 L' } })
  const item = (await call('/bootstrap', { token })).data.shopping.find((i) => i.name === 'Aceite de girasol')
  assert.equal(item.qty, 2)
  assert.equal(item.unit, 'L')
  assert.equal(item.category, 'despensa')
})

test('recordatorios: preferencias y vista previa', async () => {
  const token = (await login('m_papa')).data.token
  assert.equal((await call('/me', { method: 'PATCH', token, body: { reminderMorning: '25:00' } })).status, 400)
  assert.equal((await call('/me', { method: 'PATCH', token, body: { reminderMorning: '07:30', reminderEvening: false } })).status, 200)
  const me = (await call('/bootstrap', { token })).data.me
  assert.equal(me.reminderMorning, '07:30')
  assert.equal(me.reminderEvening, false)
  const preview = await call('/reminders/preview', { token })
  assert.equal(preview.status, 200)
  assert.match(preview.data.morning.title, /Buenos días, Andrés/)
  // Sin notificaciones activadas en este dispositivo, la prueba avisa en vez de fallar en silencio.
  assert.equal((await call('/reminders/test', { method: 'POST', token })).status, 409)
})

test('balance: quién pagó, deudas compensadas y saldar', async () => {
  const papa = (await login('m_papa')).data.token
  // Andrés paga 30 € a medias con Elena; Elena paga 10 € a medias con Andrés.
  const a = await call('/expenses', { method: 'POST', token: papa, body: { title: 'Cena', total: 30, splitMode: 'percent', paidBy: 'm_papa', splits: [{ memberId: 'm_papa', value: 50 }, { memberId: 'm_abuela', value: 50 }] } })
  assert.equal(a.status, 201)
  const b = await call('/expenses', { method: 'POST', token: papa, body: { title: 'Pan', total: 10, splitMode: 'percent', paidBy: 'm_abuela', splits: [{ memberId: 'm_papa', value: 50 }, { memberId: 'm_abuela', value: 50 }] } })
  assert.equal(b.status, 201)
  let boot = (await call('/bootstrap', { token: papa })).data
  const pair = boot.balance.find((d) => (d.from === 'm_abuela' && d.to === 'm_papa'))
  assert.equal(pair.amount, 10) // 15 − 5
  const cena = boot.expenses.find((e) => e.id === a.data.id)
  assert.equal(cena.paidBy, 'm_papa')
  assert.equal(cena.splits.find((s) => s.memberId === 'm_papa').paid, true, 'la parte de quien pagó cuenta como pagada')

  const settled = await call('/balance/settle', { method: 'POST', token: papa, body: { from: 'm_abuela', to: 'm_papa' } })
  assert.equal(settled.status, 200)
  assert.equal(settled.data.amount, 10)
  boot = (await call('/bootstrap', { token: papa })).data
  assert.ok(!boot.balance.some((d) => [d.from, d.to].includes('m_abuela') && [d.from, d.to].includes('m_papa')))

  // Deshacer deja las partes como estaban.
  await call('/balance/unsettle', { method: 'POST', token: papa, body: { items: settled.data.items } })
  boot = (await call('/bootstrap', { token: papa })).data
  assert.equal(boot.balance.find((d) => d.from === 'm_abuela' && d.to === 'm_papa').amount, 10)

  // Alguien ajeno a la pareja (y sin ser admin) no puede saldarla.
  const sofia = (await login('m_sofia')).data.token
  assert.equal((await call('/balance/settle', { method: 'POST', token: sofia, body: { from: 'm_abuela', to: 'm_papa' } })).status, 403)
})

test('agenda: crear, ver y borrar; el de hoy sale en el recordatorio', async () => {
  const papa = (await login('m_papa')).data.token
  const today = (await call('/bootstrap', { token: papa })).data.today
  const ev = await call('/events', { method: 'POST', token: papa, body: { title: 'Reunión del cole', date: today, time: '18:30' } })
  assert.equal(ev.status, 201)
  assert.equal((await call('/events', { method: 'POST', token: papa, body: { title: '', date: today } })).status, 400)
  const preview = (await call('/reminders/preview', { token: papa })).data
  assert.match(preview.morning.body, /18:30 Reunión del cole/)
  const sofia = (await login('m_sofia')).data.token
  assert.equal((await call('/events/' + ev.data.id, { method: 'DELETE', token: sofia })).status, 403)
  assert.equal((await call('/events/' + ev.data.id, { method: 'DELETE', token: papa })).status, 200)
})

test('turnos: al completar pasa a la siguiente persona y deshacer lo devuelve', async () => {
  const papa = (await login('m_papa')).data.token
  const created = await call('/tasks', { method: 'POST', token: papa, body: { title: 'Sacar al perro', recurrence: 'daily', rotation: ['m_papa', 'm_mama', 'm_sofia'] } })
  const find = async () => (await call('/bootstrap', { token: papa })).data.tasks.find((t) => t.id === created.data.id)
  assert.equal((await find()).assignedTo, 'm_papa')
  await call(`/tasks/${created.data.id}/complete`, { method: 'POST', token: papa, body: {} })
  assert.equal((await find()).assignedTo, 'm_mama')
  await call(`/tasks/${created.data.id}/undo`, { method: 'POST', token: papa })
  assert.equal((await find()).assignedTo, 'm_papa')
})

test('menú: guardar un plato y pasar sus ingredientes a la compra', async () => {
  const papa = (await login('m_papa')).data.token
  const today = (await call('/bootstrap', { token: papa })).data.today
  assert.equal((await call('/meals', { method: 'PUT', token: papa, body: { date: today, slot: 'cena', title: 'Tortilla', ingredients: ['6 huevos', 'patatas', 'cebolla'] } })).status, 200)
  const meal = (await call('/bootstrap', { token: papa })).data.meals.find((m) => m.date === today && m.slot === 'cena')
  assert.equal(meal.title, 'Tortilla')
  const sent = await call('/meals/to-shopping', { method: 'POST', token: papa, body: { ids: [meal.id] } })
  assert.equal(sent.data.count, 3)
  const shop = (await call('/bootstrap', { token: papa })).data.shopping
  const huevos = shop.find((i) => i.name === 'Huevos')
  assert.equal(huevos.qty, 6)
  assert.equal(huevos.category, 'lacteos')
  // Repetirlo no duplica lo que ya está en la lista.
  assert.equal((await call('/meals/to-shopping', { method: 'POST', token: papa, body: { ids: [meal.id] } })).data.count, 0)
  assert.equal((await call('/meals', { method: 'PUT', token: papa, body: { date: today, slot: 'cena', title: '' } })).data.removed, true)
})

test('gastos fijos: los de antes se convierten y uno nuevo apunta el de este mes', async () => {
  const token = (await login('m_papa')).data.token
  const boot = (await call('/bootstrap', { token })).data
  const month = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }).slice(0, 7)
  const alquiler = boot.expenses.find((e) => e.id === 'e_alquiler')
  assert.equal(alquiler.recurring, false)
  assert.ok(alquiler.fixedId, 'el alquiler pasa a venir de un gasto fijo')
  assert.ok(boot.fixedExpenses.some((f) => f.id === alquiler.fixedId))

  const body = { title: 'Internet', total: 40, day: 5, everyMonths: 1, splitMode: 'percent', paidBy: 'm_papa', splits: [{ memberId: 'm_papa', value: 50 }, { memberId: 'm_mama', value: 50 }] }
  const created = await call('/fixed-expenses', { method: 'POST', token, body })
  assert.equal(created.status, 201)
  const after = (await call('/bootstrap', { token })).data
  const instance = after.expenses.find((e) => e.fixedId === created.data.id)
  assert.equal(instance.period, month)
  assert.equal(instance.total, 40)
  assert.ok(after.fixedExpenses.find((f) => f.id === created.data.id).nextPeriod > month)

  const later = await call('/fixed-expenses', { method: 'POST', token, body: { ...body, title: 'Gimnasio', startNow: false } })
  assert.ok(!(await call('/bootstrap', { token })).data.expenses.some((e) => e.fixedId === later.data.id))

  assert.equal((await call('/fixed-expenses/' + created.data.id, { method: 'DELETE', token })).status, 200)
  const gone = (await call('/bootstrap', { token })).data
  assert.ok(!gone.fixedExpenses.some((f) => f.id === created.data.id))
  assert.ok(gone.expenses.some((e) => e.id === instance.id), 'el gasto ya creado se queda')
})

test('presupuesto: solo lo cambia un administrador', async () => {
  const papa = (await login('m_papa')).data.token
  const tio = (await login('m_tio')).data.token
  assert.equal((await call('/budget', { method: 'PUT', token: tio, body: { budget: 900 } })).status, 403)
  assert.equal((await call('/budget', { method: 'PUT', token: papa, body: { budget: 1500.5 } })).status, 200)
  assert.equal((await call('/bootstrap', { token: tio })).data.budget, 1500.5)
})

test('ticket: subir una foto, verla y quitarla; no acepta otros archivos', async () => {
  const token = (await login('m_papa')).data.token
  const url = BASE + '/expenses/e_alquiler/receipt'
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)])
  const headers = { Authorization: 'Bearer ' + token }
  const bad = await fetch(url, { method: 'PUT', headers: { ...headers, 'Content-Type': 'image/jpeg' }, body: Buffer.from('<html>no</html>') })
  assert.equal(bad.status, 400)
  const ok = await fetch(url, { method: 'PUT', headers: { ...headers, 'Content-Type': 'image/jpeg' }, body: jpeg })
  assert.equal(ok.status, 200)
  assert.equal((await call('/bootstrap', { token })).data.expenses.find((e) => e.id === 'e_alquiler').hasReceipt, true)
  const got = await fetch(url, { headers })
  assert.equal(got.headers.get('content-type'), 'image/jpeg')
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), jpeg)
  assert.equal((await fetch(url)).status, 401)
  assert.equal((await fetch(url, { method: 'DELETE', headers })).status, 200)
  assert.equal((await fetch(url, { headers })).status, 404)
})

test('sin conexión: ids del móvil, reintentos sin duplicar y acciones sobre lo creado', async () => {
  const token = (await login('m_papa')).data.token
  const bulk = { items: [{ name: 'Mostaza', id: 'c-mostaza0001xyz' }] }
  assert.equal((await call('/shopping/bulk', { method: 'POST', token, body: bulk })).data.count, 1)
  const again = await call('/shopping/bulk', { method: 'POST', token, body: bulk })
  assert.equal(again.status, 200)
  assert.equal(again.data.count, 0)
  assert.equal((await call('/shopping/c-mostaza0001xyz/buy', { method: 'POST', token })).status, 200)
  const items = (await call('/bootstrap', { token })).data.shopping.filter((i) => i.name === 'Mostaza')
  assert.equal(items.length, 1)
  assert.equal(items[0].status, 'bought')

  const exp = { id: 'c-gastooffline01', title: 'Pizza', total: 20, splitMode: 'percent', paidBy: 'm_papa', splits: [{ memberId: 'm_papa', value: 50 }, { memberId: 'm_mama', value: 50 }] }
  assert.equal((await call('/expenses', { method: 'POST', token, body: exp })).status, 201)
  assert.equal((await call('/expenses', { method: 'POST', token, body: exp })).status, 200)
  assert.equal((await call('/expenses/c-gastooffline01/paid', { method: 'POST', token, body: { memberId: 'm_mama', paid: true } })).status, 200)
  const boot = (await call('/bootstrap', { token })).data
  assert.equal(boot.expenses.filter((e) => e.title === 'Pizza').length, 1)
  assert.ok(boot.expenses.find((e) => e.id === 'c-gastooffline01').allPaid)

  const ev = { id: 'c-eventooffline1', title: 'Pediatra', date: '2030-01-10' }
  assert.equal((await call('/events', { method: 'POST', token, body: ev })).status, 201)
  assert.equal((await call('/events', { method: 'POST', token, body: ev })).status, 200)
  assert.equal((await call('/bootstrap', { token })).data.events.filter((e) => e.title === 'Pediatra').length, 1)
  assert.equal((await call('/expenses', { method: 'POST', token, body: { ...exp, id: 'mal-id' } })).status, 201, 'un id con otro formato se ignora')
})

test('planes: un hogar nuevo es Gratis, tiene límites y el pago lo pasa a Completo', async () => {
  // (la prueba del límite de creación ya gastó los hogares de esta IP: se crea desde superadmin)
  const admin = (await adminCall('/login', { method: 'POST', body: { user: 'root', password: 'clave-de-prueba' } })).data.token
  const created = await adminCall('/households', { method: 'POST', token: admin, body: { name: 'Casa Plan', memberName: 'Ana' } })
  assert.equal(created.status, 201)
  const members = (await call('/households/lookup?code=' + created.data.code)).data.members
  const first = await call('/auth/login', { method: 'POST', body: { code: created.data.code, memberId: members[0].id, pin: created.data.pin } })
  const token = first.data.token
  assert.equal((await call('/me', { method: 'PATCH', token, body: { pin: '4826' } })).status, 200)
  const boot = (await call('/bootstrap', { token })).data
  assert.equal(boot.plan.plan, 'free')
  assert.ok(boot.plans.full.priceCents > 0)
  const papa = (await call('/bootstrap', { token: (await login('m_papa')).data.token })).data
  assert.equal(papa.plan.plan, 'full', 'las casas de antes quedan con todo')

  const me = boot.me.id
  const fixed = await call('/fixed-expenses', { method: 'POST', token, body: { title: 'Luz', total: 50, day: 1, everyMonths: 1, splitMode: 'percent', paidBy: me, splits: [{ memberId: me, value: 100 }] } })
  assert.equal(fixed.status, 402)
  assert.equal(fixed.data.upgrade, true)
  assert.equal((await call('/meals', { method: 'PUT', token, body: { date: '2030-01-01', slot: 'cena', title: 'Sopa' } })).status, 402)
  for (const name of ['Beto', 'Carla', 'Dani']) assert.equal((await call('/members', { method: 'POST', token, body: { name } })).status, 201)
  assert.equal((await call('/members', { method: 'POST', token, body: { name: 'Eva' } })).status, 402, 'Gratis: hasta 4 personas')

  // Aviso de Stripe: con firma mala se rechaza; con la buena activa el plan una sola vez.
  const event = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_1', payment_status: 'paid', client_reference_id: boot.household.id, amount_total: 1499, currency: 'eur' } } })
  const t = Math.floor(Date.now() / 1000)
  const sig = crypto.createHmac('sha256', 'whsec_prueba').update(`${t}.${event}`).digest('hex')
  const hook = (signature) => fetch(BASE + '/billing/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': signature }, body: event })
  assert.equal((await hook(`t=${t},v1=${'0'.repeat(64)}`)).status, 400)
  assert.equal((await hook(`t=${t},v1=${sig}`)).status, 200)
  assert.equal((await hook(`t=${t},v1=${sig}`)).status, 200)
  assert.equal((await call('/bootstrap', { token })).data.plan.plan, 'full')
  assert.equal((await call('/members', { method: 'POST', token, body: { name: 'Eva' } })).status, 201)

  const plans = (await adminCall('/plans', { token: admin })).data
  assert.equal(plans.payments.filter((p) => p.household === 'Casa Plan').length, 1, 'el mismo pago no se cuenta dos veces')
  assert.equal((await adminCall(`/households/${boot.household.id}/plan`, { method: 'POST', token: admin, body: { plan: 'free' } })).status, 200)
  assert.equal((await call('/bootstrap', { token })).data.plan.plan, 'free')
})

test('web pública: páginas, datos estructurados, sitemap, robots y llms.txt', async () => {
  const page = async (p) => { const r = await fetch(`http://127.0.0.1:${PORT}${p}`, { redirect: 'manual' }); return { status: r.status, text: await r.text(), headers: r.headers } }
  const home = await page('/')
  assert.equal(home.status, 200)
  assert.match(home.text, /<h1>/)
  assert.match(home.text, /"@type":"SoftwareApplication"/)
  assert.match(home.text, /rel="canonical"/)
  for (const m of home.text.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1])
  const faq = await page('/preguntas-frecuentes')
  assert.match(faq.text, /"@type":"FAQPage"/)
  assert.equal((await page('/precios')).status, 200)
  assert.match((await page('/sitemap.xml')).text, /<loc>http:\/\/127\.0\.0\.1:\d+\/precios<\/loc>/)
  assert.match((await page('/robots.txt')).text, /Disallow: \/api\//)
  assert.match((await page('/llms.txt')).text, /## Preguntas frecuentes/)
  const invite = await page('/?casa=CASA-DEMO')
  assert.equal(invite.status, 302)
  assert.equal(invite.headers.get('location'), '/inicio?casa=CASA-DEMO')
  assert.match((await page('/inicio')).text, /authOverlay/)
  assert.equal((await page('/no-existe')).status, 404)
})

test('superadmin: ajustes del sitio, FAQs, IndexNow y auditoría', async () => {
  const admin = (await adminCall('/login', { method: 'POST', body: { user: 'root', password: 'clave-de-prueba' } })).data.token
  const site = (await adminCall('/site', { token: admin })).data
  assert.ok(site.faqs.length >= 8, 'vienen preguntas de serie')
  assert.equal((await adminCall('/site', { method: 'PUT', token: admin, body: { siteUrl: 'javascript:alert(1)' } })).status, 400)
  assert.equal((await adminCall('/site', { method: 'PUT', token: admin, body: { ownerName: 'Ana Prueba', contactEmail: 'hola@ejemplo.com', verification: { google: 'abc123' } } })).status, 200)
  const home = await (await fetch(`http://127.0.0.1:${PORT}/`)).text()
  assert.match(home, /google-site-verification" content="abc123"/)
  assert.match(home, /"@type":"Person"/)
  const key = (await adminCall('/site', { token: admin })).data.site.indexNowKey
  assert.equal(await (await fetch(`http://127.0.0.1:${PORT}/${key}.txt`)).text(), key)

  const created = await adminCall('/faqs', { method: 'POST', token: admin, body: { question: '¿Pregunta de prueba?', answer: 'Respuesta <b>de</b> prueba.', category: 'Pruebas' } })
  assert.equal(created.status, 201)
  const faqHtml = await (await fetch(`http://127.0.0.1:${PORT}/preguntas-frecuentes`)).text()
  assert.match(faqHtml, /Respuesta &lt;b&gt;de&lt;\/b&gt; prueba/, 'el texto se escapa')
  const audit = (await adminCall('/seo/audit', { token: admin })).data
  assert.ok(audit.pages.length >= 6)
  assert.equal((await adminCall('/seo/indexnow', { method: 'POST', token: admin })).status, 400, 'sin dirección https no se envía')
})

test('comparador de precios: ajustes del hogar y ordenar la lista por supermercado', async () => {
  const token = (await login('m_papa')).data.token
  const plan = (await call('/prices/plan', { token })).data
  assert.equal(plan.available, false, 'sin importar todavía no hay precios')
  assert.equal(plan.source.name, 'OpenCesta')
  assert.equal((await call('/prices/settings', { method: 'PUT', token, body: { postalCode: '123' } })).status, 400)
  const saved = await call('/prices/settings', { method: 'PUT', token, body: { postalCode: '08012', chains: ['mercadona', 'dia'] } })
  assert.equal(saved.data.settings.zones.mercadona, 'bcn1')
  const item = (await call('/bootstrap', { token })).data.shopping.find((i) => i.status === 'pending')
  const applied = await call('/prices/apply', { method: 'POST', token, body: { assignment: { [item.id]: 'dia', otro: 'tienda-falsa' } } })
  assert.equal(applied.data.count, 1)
  const after = (await call('/bootstrap', { token })).data.shopping.find((i) => i.id === item.id)
  assert.deepEqual(after.stores, ['Dia'])
  assert.equal((await call('/prices/pick', { method: 'PUT', token, body: { chain: 'lidl', name: 'leche', sku: '1' } })).status, 400)
})

test('modo «De compras»: tarjetas por tienda, precio pagado y aviso final', async () => {
  const token = (await login('m_papa')).data.token
  await call('/shopping/bulk', { method: 'POST', token, body: { items: [{ name: 'Café molido', category: 'despensa', stores: ['Lidl'] }, { name: 'Sal fina', category: 'despensa' }] } })
  const session = (await call('/prices/session?store=Lidl', { token })).data
  assert.equal(session.store, 'Lidl')
  const cafe = session.items.find((i) => i.name === 'Café molido')
  assert.equal(cafe.here, true)
  assert.ok(session.items.findIndex((i) => !i.here) === -1 || session.items.findIndex((i) => !i.here) > session.items.indexOf(cafe), 'lo de otra tienda va al final')
  assert.equal(cafe.price, null, 'sin datos de esa tienda todavía')

  assert.equal((await call(`/shopping/${cafe.id}/buy`, { method: 'POST', token, body: { price: 3.49, qty: 2, store: 'Lidl', quiet: true } })).status, 200)
  const bought = (await call('/bootstrap', { token })).data.shopping.find((i) => i.id === cafe.id)
  assert.equal(bought.status, 'bought')
  assert.equal(bought.qty, 2)

  await call('/shopping/bulk', { method: 'POST', token, body: { items: [{ name: 'Café molido', category: 'despensa' }] } })
  const again = (await call('/prices/session?store=lidl', { token })).data.items.find((i) => i.name === 'Café molido')
  assert.equal(again.price, 3.49, 'la próxima vez sale lo que pagasteis')
  assert.equal(again.priceSource, 'paid')

  assert.equal((await call('/shopping/trip', { method: 'POST', token, body: { store: 'Lidl', count: 1, total: 6.98 } })).status, 200)
  assert.equal((await call('/shopping/trip', { method: 'POST', token, body: { store: 'Lidl', count: 0 } })).status, 400)
})
