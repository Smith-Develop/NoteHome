// Pruebas de la API con el servidor real y una base de datos temporal
// (la casa de demostración CASA-DEMO, PIN 1234).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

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
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: dataDir, TZ: 'Europe/Madrid', SUPERADMIN_USER: 'root', SUPERADMIN_PASSWORD: 'clave-de-prueba' },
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
