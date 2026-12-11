// Comparador de precios: emparejar, calcular la cesta y leer el paquete .tar.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'notehome-prices-'))
const m = await import('../server/prices.js')

const row = (sku, display_name, unit_price, reference_price, reference_format, extra = {}) => ({ sku, display_name, unit_price, reference_price, reference_format, captured_at: '2026-12-10', ...extra })
m.storeRows('mercadona', 'mad1', [
  row('1', 'Leche entera Hacendado', 0.96, 0.96, 'L'),
  row('2', 'Galletas con leche Hacendado', 1.2, 2.4, 'kg'),
  row('3', 'Aceite de oliva 0,4º Hacendado', 16.25, 3.25, 'L'),
  row('4', 'Aceite de oliva 0,4º Hacendado', 3.5, 3.5, 'L'),
  row('5', 'Huevos de codorniz', 1.75, 1.17, 'dc'),
  row('6', 'Huevos grandes L Hacendado', 2.4, 2.4, 'dc'),
])
m.storeRows('dia', 'es-default', [row('a', 'Leche entera Dia Láctea 1 L', 0.89, 0.89, 'L'), row('b', 'Aceite de oliva Dia 1 L', 3.9, 3.9, 'L')])

test('empareja por la primera palabra y prefiere el formato de casa', () => {
  assert.equal(m.candidates('mercadona', 'mad1', 'Leche')[0].name, 'Leche entera Hacendado', 'no confunde con «galletas con leche»')
  assert.equal(m.candidates('mercadona', 'mad1', 'Aceite de oliva')[0].price, 3.5, 'la botella de 1 L antes que la garrafa de 5 L')
  assert.equal(m.candidates('mercadona', 'mad1', 'huevos')[0].sku, '6', 'los de codorniz no salen por defecto')
  assert.equal(m.candidates('mercadona', 'mad1', 'Plátanos').length, 0)
})

test('coste según la cantidad apuntada', () => {
  const p = { price: 3.5, ref_price: 3.5, ref_format: 'L' }
  assert.equal(m.costFor(p, 2, 'ud'), 7)
  assert.equal(m.costFor({ price: 3.35, ref_price: 0.28, ref_format: 'ud' }, 12, 'ud'), 3.35, '«12 huevos» es un paquete')
  assert.equal(m.costFor({ name: 'Plátano de Canarias IGP', url: 'https://tienda.mercadona.es/product/3819/platano-canarias-igp-pieza', price: 0.47 }, 6, 'ud'), 2.82, 'lo que va por pieza se multiplica')
  assert.equal(m.costFor(p, 500, 'ml'), 1.75)
  assert.equal(m.costFor({ price: 2, ref_price: 4, ref_format: 'kg' }, 250, 'g'), 1)
})

test('la mejor combinación prioriza tener precio de todo y luego el total', () => {
  const items = [
    { id: 'x', offers: { mercadona: { cost: 1 }, dia: { cost: 0.9 } } },
    { id: 'y', offers: { mercadona: { cost: 3.5 } } },
  ]
  const { best, singles } = m.bestPlan(items, ['mercadona', 'dia'])
  assert.deepEqual(best.chains, ['mercadona', 'dia'])
  assert.equal(best.total, 4.4)
  assert.deepEqual(best.assignment, { x: 'dia', y: 'mercadona' })
  assert.equal(singles[0].chains[0], 'mercadona', 'Dia solo no tiene el aceite')
})

test('zona de Mercadona según el código postal', () => {
  assert.equal(m.zonesForPostalCode('08012').mercadona, 'bcn1')
  assert.equal(m.zonesForPostalCode('46001').mercadona, 'vlc1')
  assert.equal(m.zonesForPostalCode('03001').mercadona, 'alc1')
  assert.equal(m.zonesForPostalCode('41001').mercadona, 'mad1')
})

test('lee un .tar con nombres largos', () => {
  const header = (name, size, type = '0') => {
    const h = Buffer.alloc(512)
    h.write(name.slice(0, 100), 0)
    h.write(size.toString(8).padStart(11, '0') + '\0', 124)
    h.write(type, 156)
    return h
  }
  const pad = (b) => Buffer.concat([b, Buffer.alloc((512 - (b.length % 512)) % 512)])
  const long = 'data/chain=dia/zone=es-default/date=2026-12-10/' + 'x'.repeat(60) + '/prices.parquet'
  const pax = Buffer.from(`${long.length + 12} path=${long}\n`)
  const body = Buffer.from('contenido')
  const tar = Buffer.concat([header('PaxHeader', pax.length, 'x'), pad(pax), header('corto', body.length), pad(body), Buffer.alloc(1024)])
  const entries = [...m.untar(tar)]
  assert.equal(entries.length, 1)
  assert.equal(entries[0].name, long)
  assert.equal(entries[0].data.toString(), 'contenido')
})

test('buscar mientras se escribe, por pasillo y en otra cadena sin su marca blanca', () => {
  const zones = m.zonesForPostalCode('28001')
  const { items } = m.searchProducts(['mercadona', 'dia'], zones, { q: 'lech' })
  assert.ok(items.length >= 2)
  assert.ok(items.every((p) => /leche/i.test(p.name)), 'a medio escribir ya encuentra «leche»')
  assert.ok(m.searchProducts(['mercadona'], zones, { cat: 'lacteos' }).items.every((p) => p.cat === 'lacteos'))
  assert.equal(m.candidates('dia', 'es-default', 'Leche entera Hacendado')[0]?.sku, 'a', 'en Dia busca «leche entera»')
  assert.equal(m.productCategory('Yogur de fresa'), 'lacteos')
})

test('reparte entre todas las tiendas si así sale más barato', () => {
  const items = [
    { id: 'a', offers: { mercadona: { cost: 1 }, dia: { cost: 2 }, ahorramas: { cost: 3 } } },
    { id: 'b', offers: { mercadona: { cost: 3 }, dia: { cost: 1 }, ahorramas: { cost: 3 } } },
    { id: 'c', offers: { mercadona: { cost: 3 }, dia: { cost: 3 }, ahorramas: { cost: 1 } } },
  ]
  const { best } = m.bestPlan(items, ['mercadona', 'dia', 'ahorramas'])
  assert.deepEqual(best.chains, ['mercadona', 'dia', 'ahorramas'])
  assert.equal(best.total, 3)
})
