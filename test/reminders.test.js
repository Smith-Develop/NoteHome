// Cuándo se envían los recordatorios y qué dicen.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

let lib
before(async () => {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'notehome-rem-'))
  lib = await import('../server/reminders.js')
})

const at = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m }

test('se envía a su hora, y si el servidor estuvo parado, hasta 3 horas tarde', () => {
  const base = { time: '08:30', lastSent: '2026-12-03', today: '2026-12-04' }
  assert.equal(lib.shouldSend({ ...base, nowMinutes: at('08:29') }), false)
  assert.equal(lib.shouldSend({ ...base, nowMinutes: at('08:30') }), true)
  assert.equal(lib.shouldSend({ ...base, nowMinutes: at('11:29') }), true)
  assert.equal(lib.shouldSend({ ...base, nowMinutes: at('11:30') }), false)
})

test('nunca dos veces el mismo día y nada si está desactivado', () => {
  assert.equal(lib.shouldSend({ time: '08:30', lastSent: '2026-12-04', today: '2026-12-04', nowMinutes: at('09:00') }), false)
  assert.equal(lib.shouldSend({ time: '', lastSent: null, today: '2026-12-04', nowMinutes: at('09:00') }), false)
})

const me = { id: 'm1', name: 'Andrés García' }
const task = (title, extra = {}) => ({ title, isDone: false, multiPerDay: false, state: 'today', assignedTo: null, ...extra })

test('mañana: lo de hoy, lo atrasado y la compra urgente; nada de otros ni repetibles', () => {
  const tasks = [
    task('Lavar los platos'),
    task('Sacar la basura', { assignedTo: 'm1' }),
    task('Poner una lavadora', { state: 'overdue' }),
    task('Bañar al bebé', { assignedTo: 'm2' }),
    task('Cambiar al bebé', { multiPerDay: true }),
    task('Regar', { state: 'upcoming' }),
  ]
  const msg = lib.buildReminder('morning', me, tasks, { urgentShopping: 2 })
  assert.equal(msg.title, 'Buenos días, Andrés ☀️')
  assert.equal(msg.body, 'Hoy: Lavar los platos y Sacar la basura. Atrasada: Poner una lavadora. 🛒 2 cosas urgentes en la compra.')
})

test('mañana sin nada pendiente: no se envía', () => {
  assert.equal(lib.buildReminder('morning', me, [task('Hecha', { isDone: true })], { urgentShopping: 0 }), null)
})

test('tarde: solo las tareas asignadas a esa persona', () => {
  const tasks = [task('Lavar los platos'), task('Sacar la basura', { assignedTo: 'm1' }), task('Tender', { assignedTo: 'm1', state: 'overdue' })]
  const msg = lib.buildReminder('evening', me, tasks)
  assert.equal(msg.body, 'Sacar la basura y Tender. Márcalas cuando termines.')
  assert.equal(lib.buildReminder('evening', me, [task('Lavar los platos')]), null)
})

test('recordatorio con hora: solo si toca hoy o va atrasada y no está hecha', () => {
  const base = { id: 't1', title: 'Sacar la basura', remindAt: '21:00', state: 'today', isDone: false }
  assert.equal(lib.taskReminderDue(base), true)
  assert.equal(lib.taskReminderDue({ ...base, state: 'overdue' }), true)
  assert.equal(lib.taskReminderDue({ ...base, state: 'done', isDone: true }), false)
  assert.equal(lib.taskReminderDue({ ...base, state: 'upcoming' }), false)
  assert.equal(lib.taskReminderDue({ ...base, remindAt: '' }), false)
  assert.equal(lib.taskReminderDue({ ...base, multiPerDay: true, completionsToday: 1 }), false)
  assert.equal(lib.taskReminderDue({ ...base, multiPerDay: true, completionsToday: 0 }), true)
})

test('recordatorio con hora: a la persona asignada, o a toda la casa si no tiene', () => {
  assert.deepEqual(lib.taskReminderRecipients({ assignedTo: 'b' }, ['a', 'b', 'c']), ['b'])
  assert.deepEqual(lib.taskReminderRecipients({ assignedTo: 'x' }, ['a', 'b']), [])
  assert.deepEqual(lib.taskReminderRecipients({ assignedTo: null }, ['a', 'b']), ['a', 'b'])
  const msg = lib.buildTaskReminder({ id: 't1', title: 'Sacar la basura', remindAt: '21:00', state: 'today' })
  assert.equal(msg.title, 'Sacar la basura')
  assert.match(msg.body, /21:00/)
  assert.equal(msg.tag, 'task-remind-t1')
})
