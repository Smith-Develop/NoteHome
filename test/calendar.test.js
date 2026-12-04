// Cuándo ocurre un evento de la agenda que se repite.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { occursOn } from '../server/calendar.js'

test('un evento sin repetir solo ocurre su día', () => {
  const e = { date: '2026-12-04', repeat: 'none' }
  assert.equal(occursOn(e, '2026-12-04'), true)
  assert.equal(occursOn(e, '2026-12-11'), false)
})

test('semanal: mismo día de la semana y nunca antes de empezar', () => {
  const e = { date: '2026-12-04', repeat: 'weekly' }
  assert.equal(occursOn(e, '2026-12-11'), true)
  assert.equal(occursOn(e, '2026-12-12'), false)
  assert.equal(occursOn(e, '2026-11-27'), false)
})

test('mensual: el 31 cae en el último día de los meses cortos', () => {
  const e = { date: '2026-01-31', repeat: 'monthly' }
  assert.equal(occursOn(e, '2026-02-28'), true)
  assert.equal(occursOn(e, '2026-04-30'), true)
  assert.equal(occursOn(e, '2026-05-31'), true)
  assert.equal(occursOn(e, '2026-05-30'), false)
})

test('anual: cumpleaños, y el 29 de febrero se celebra el 28 si no es bisiesto', () => {
  assert.equal(occursOn({ date: '1950-07-15', repeat: 'yearly' }, '2026-07-15'), true)
  const leap = { date: '2024-02-29', repeat: 'yearly' }
  assert.equal(occursOn(leap, '2027-02-28'), true)
  assert.equal(occursOn(leap, '2028-02-29'), true)
  assert.equal(occursOn(leap, '2028-02-28'), false)
})
