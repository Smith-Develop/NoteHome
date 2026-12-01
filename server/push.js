import fs from 'node:fs'
import path from 'node:path'
import webpush from 'web-push'
import { DATA_DIR, db } from './db.js'

const VAPID_FILE = path.join(DATA_DIR, 'vapid.json')

function loadKeys() {
  try {
    const parsed = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8'))
    if (parsed.publicKey && parsed.privateKey) return parsed
  } catch {
    /* generamos claves nuevas */
  }
  const keys = webpush.generateVAPIDKeys()
  fs.writeFileSync(VAPID_FILE, JSON.stringify(keys, null, 2), { mode: 0o600 })
  return keys
}

const keys = loadKeys()
const subject = process.env.VAPID_SUBJECT || 'mailto:hola@notehome.local'

webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey)

export const vapidPublicKey = keys.publicKey

export function getSubscriptions(memberIds) {
  if (!memberIds.length) return []
  const placeholders = memberIds.map(() => '?').join(',')
  return db
    .prepare(
      `SELECT ps.id, ps.member_id, ps.endpoint, ps.p256dh, ps.auth, m.name
       FROM push_subscriptions ps
       JOIN members m ON m.id = ps.member_id
       WHERE ps.member_id IN (${placeholders}) AND m.push_enabled = 1 AND m.active = 1`,
    )
    .all(...memberIds)
}

function dropSubscription(id) {
  db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(id)
}

export async function sendToMembers(memberIds, payload) {
  const unique = [...new Set(memberIds)].filter(Boolean)
  const subscriptions = getSubscriptions(unique)
  if (!subscriptions.length) return { sent: 0, skipped: unique.length }

  const body = JSON.stringify({
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    ...payload,
  })

  const results = await Promise.allSettled(
    subscriptions.map((sub) =>
      webpush
        .sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          body,
          { TTL: 60 * 60 * 12, urgency: 'normal' },
        )
        .catch((error) => {
          if (error?.statusCode === 404 || error?.statusCode === 410) dropSubscription(sub.id)
          throw error
        }),
    ),
  )

  const sent = results.filter((r) => r.status === 'fulfilled').length
  if (sent < subscriptions.length) {
    console.warn(`[push] ${subscriptions.length - sent} envío(s) fallido(s) de ${subscriptions.length}`)
  }
  return { sent, skipped: unique.length - sent }
}

export function notifyHouseholdMembers(memberIds, payload) {
  // No bloquea la respuesta HTTP; los errores se registran.
  sendToMembers(memberIds, payload).catch((error) => {
    console.error('[push] error inesperado', error?.message || error)
  })
}
