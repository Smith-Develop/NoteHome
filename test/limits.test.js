// El bloqueo por PIN fallido se guarda en la base: sigue tras reiniciar.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const PORT = 3800 + Math.floor(Math.random() * 400)
const BASE = `http://127.0.0.1:${PORT}/api`
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'notehome-limits-'))

async function start() {
  const server = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: dataDir, TZ: 'Europe/Madrid', PRICES_IMPORT: 'off' },
    stdio: 'ignore',
  })
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(BASE + '/health')).ok) return server
    } catch { /* aún arrancando */ }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('El servidor no arrancó')
}
const login = (pin) => fetch(BASE + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'CASA-DEMO', memberId: 'm_tio', pin }) })

test('el bloqueo de PIN sobrevive a un reinicio del servidor', async () => {
  let server = await start()
  for (let i = 0; i < 5; i++) await login('000' + i)
  assert.equal((await login('1234')).status, 429)
  server.kill()
  await new Promise((r) => server.once('exit', r))
  server = await start()
  try {
    assert.equal((await login('1234')).status, 429)
  } finally {
    server.kill()
  }
})
