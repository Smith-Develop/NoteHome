import { db, dateKey } from './db.js'
import { sendToMembers } from './push.js'

// Recordatorios por notificación push:
// - por la mañana, a la hora que elija cada persona: lo que toca hoy, lo
//   atrasado y las compras urgentes;
// - a las 20:00, solo si le quedan tareas suyas sin hacer;
// - a la hora que tenga puesta cada tarea («Recordármelo a las…»), el día que
//   toca y solo si sigue sin hacer.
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

// ¿Hay que recordar hoy esta tarea? Solo si tiene hora, toca hoy (o va
// atrasada) y nadie la ha hecho todavía.
export function taskReminderDue(task) {
  if (!task || !TIME_RE.test(task.remindAt || '')) return false
  if (task.isDone || task.state === 'done' || task.state === 'upcoming') return false
  if (task.multiPerDay && Number(task.completionsToday) > 0) return false
  return task.state === 'today' || task.state === 'overdue'
}

// A quién se le recuerda: a la persona asignada (o a quien le toca el turno);
// si es de toda la casa, a todos los que pueden verla.
export function taskReminderRecipients(task, memberIds) {
  if (task.assignedTo) return memberIds.includes(task.assignedTo) ? [task.assignedTo] : []
  return [...memberIds]
}

export function buildTaskReminder(task) {
  return {
    title: task.title,
    body: task.state === 'overdue' ? `Va atrasada. Es la hora (${task.remindAt}): márcala cuando termines.` : `Es la hora (${task.remindAt}). Márcala cuando termines.`,
    url: '/tareas',
    tag: `task-remind-${task.id}`,
  }
}

// `context(member)` devuelve { tasks, urgentShopping } con las tareas ya
// filtradas por lo que esa persona puede ver.
// `taskContext(row)` devuelve { task, memberIds }: la tarea ya preparada y
// las personas activas de la casa que pueden verla.
export function startReminders(context, taskContext) {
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
    if (!taskContext) return
    const rows = db
      .prepare(`SELECT * FROM tasks WHERE archived = 0 AND remind_at != '' AND (remind_sent IS NULL OR remind_sent != ?)`)
      .all(today)
    for (const row of rows) {
      if (!shouldSend({ nowMinutes, time: row.remind_at, lastSent: row.remind_sent, today })) continue
      db.prepare('UPDATE tasks SET remind_sent = ? WHERE id = ?').run(today, row.id)
      try {
        const { task, memberIds } = taskContext(row)
        if (!taskReminderDue(task)) continue
        const to = taskReminderRecipients(task, memberIds)
        if (to.length) await sendToMembers(to, buildTaskReminder(task))
      } catch (error) {
        console.error('[recordatorios] no se pudo enviar el de una tarea', error?.message || error)
      }
    }
  }
  // Un fallo aquí nunca debe tumbar el servidor.
  const safeTick = () => tick().catch((error) => console.error('[recordatorios] error', error?.message || error))
  safeTick()
  setInterval(safeTick, 60_000).unref()
}
