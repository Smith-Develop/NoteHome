import { db, dateKey } from './db.js'
import { sendToMembers } from './push.js'

// Recordatorios por notificación push:
// - por la mañana, a la hora que elija cada persona: lo que toca hoy, lo
//   atrasado y las compras urgentes;
// - a las 20:00, solo si le quedan tareas suyas sin hacer.
// La hora es la del servidor (TZ, Europe/Madrid por defecto).

export const EVENING_TIME = '20:00'
const WINDOW_MIN = 180 // si el servidor estuvo parado, se envía hasta 3 h tarde
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number)
  return h * 60 + m
}

export function shouldSend({ nowMinutes, time, lastSent, today }) {
  if (!time || !TIME_RE.test(time) || lastSent === today) return false
  const target = toMinutes(time)
  return nowMinutes >= target && nowMinutes < target + WINDOW_MIN
}

function listNames(tasks, max = 3) {
  const names = tasks.slice(0, max).map((t) => t.title)
  const rest = tasks.length - names.length
  if (!names.length) return ''
  if (rest > 0) return `${names.join(', ')} y ${rest} más`
  if (names.length === 1) return names[0]
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

// Tareas pendientes de hoy o atrasadas que le tocan a esta persona: las
// asignadas a ella y las que son de toda la casa.
function dueFor(member, tasks, { onlyMine = false } = {}) {
  return tasks.filter(
    (t) =>
      !t.isDone &&
      !t.multiPerDay &&
      (t.state === 'today' || t.state === 'overdue') &&
      (onlyMine ? t.assignedTo === member.id : !t.assignedTo || t.assignedTo === member.id),
  )
}

export function buildReminder(kind, member, tasks, extra = {}) {
  const urgentShopping = extra.urgentShopping || 0
  const firstName = String(member.name || '').split(' ')[0]
  if (kind === 'morning') {
    const due = dueFor(member, tasks)
    const overdue = due.filter((t) => t.state === 'overdue')
    const today = due.filter((t) => t.state === 'today')
    const parts = []
    const events = extra.events || []
    if (events.length) parts.push(`📅 ${events.slice(0, 3).map((e) => (e.time ? `${e.time} ${e.title}` : e.title)).join(', ')}.`)
    if (today.length) parts.push(`Hoy: ${listNames(today)}.`)
    if (overdue.length) parts.push(`Atrasada${overdue.length > 1 ? 's' : ''}: ${listNames(overdue, 2)}.`)
    if (urgentShopping) parts.push(`🛒 ${urgentShopping} ${urgentShopping === 1 ? 'cosa urgente' : 'cosas urgentes'} en la compra.`)
    if (!parts.length) return null
    return { title: `Buenos días, ${firstName} ☀️`, body: parts.join(' '), url: '/inicio', tag: 'reminder-morning' }
  }
  const mine = dueFor(member, tasks, { onlyMine: true })
  if (!mine.length) return null
  return {
    title: 'Te queda por hacer hoy',
    body: `${listNames(mine)}. Márcala${mine.length > 1 ? 's' : ''} cuando termines.`,
    url: '/tareas',
    tag: 'reminder-evening',
  }
}

// `context(member)` devuelve { tasks, urgentShopping } con las tareas ya
// filtradas por lo que esa persona puede ver.
export function startReminders(context) {
  const tick = async () => {
    const now = new Date()
    const nowMinutes = now.getHours() * 60 + now.getMinutes()
    const today = dateKey(now)
    const members = db
      .prepare(
        `SELECT m.* FROM members m
         WHERE m.active = 1 AND m.push_enabled = 1
           AND EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.member_id = m.id)`,
      )
      .all()
    for (const member of members) {
      const jobs = [
        ['morning', member.reminder_morning, member.last_morning_sent, 'last_morning_sent'],
        ['evening', member.reminder_evening ? EVENING_TIME : '', member.last_evening_sent, 'last_evening_sent'],
      ]
      for (const [kind, time, lastSent, column] of jobs) {
        if (!shouldSend({ nowMinutes, time, lastSent, today })) continue
        // Se marca antes de enviar: aunque falle, no se repite cada minuto.
        db.prepare(`UPDATE members SET ${column} = ? WHERE id = ?`).run(today, member.id)
        try {
          const ctx = context(member)
          const message = buildReminder(kind, member, ctx.tasks, ctx)
          if (message) await sendToMembers([member.id], message)
        } catch (error) {
          console.error('[recordatorios] no se pudo enviar', error?.message || error)
        }
      }
    }
  }
  // Un fallo aquí nunca debe tumbar el servidor.
  const safeTick = () => tick().catch((error) => console.error('[recordatorios] error', error?.message || error))
  safeTick()
  setInterval(safeTick, 60_000).unref()
}
