// Fechas de las tareas que se repiten. Usa una base de datos temporal para
// no tocar la de ./data.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

let lib
before(async () => {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'notehome-test-'))
  lib = await import('../server/db.js')
})

test('diaria y cada X días', () => {
  assert.equal(lib.nextDue('2026-12-04', 'daily'), '2026-12-05')
  assert.equal(lib.nextDue('2026-12-04', 'custom', 3), '2026-12-07')
})

test('de lunes a viernes salta el fin de semana', () => {
  // 4 de diciembre de 2026 es viernes
  assert.equal(lib.nextDue('2026-12-04', 'weekdays'), '2026-12-07')
})

test('semanal con día fijo va al siguiente día de la semana', () => {
  // weekday 1 = lunes
  assert.equal(lib.nextDue('2026-12-04', 'weekly', 1, 1), '2026-12-07')
  assert.equal(lib.upcomingWeekday(5, '2026-12-04'), '2026-12-04')
})

test('mensual en día 31 se ajusta al último día del mes', () => {
  assert.equal(lib.nextDue('2027-01-31', 'monthly'), '2027-02-28')
  assert.equal(lib.nextDue('2026-12-15', 'monthly'), '2027-01-15')
})

test('el PIN inicial es de 4 dígitos y no es obvio', () => {
  for (let i = 0; i < 200; i++) {
    const pin = lib.randomPin()
    assert.match(pin, /^\d{4}$/)
    assert.notEqual(pin, '1234')
  }
})
