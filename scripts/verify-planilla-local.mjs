import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const base = 'http://127.0.0.1:3120', api = `${base}/api/planilla-local`
let state = await (await fetch(api)).json()
assert.equal(state.revision, 0, 'Ejecutar solo sobre una copia local vacía, antes de cargar datos del dueño')
let checks = 0
async function command(command, options = {}) {
  const body = { command, revision: state.revision, operationId: randomUUID(), ...options }
  const response = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const result = await response.json()
  return { response, result, body }
}
async function save(c) { const r = await command(c); assert.equal(r.response.status, 200, JSON.stringify(r.result)); state = r.result; checks++; return r }
async function reject(c, options = {}) { const old = JSON.stringify(state), r = await command(c, options); assert.equal(r.response.status, 400); assert.equal(JSON.stringify(await (await fetch(api)).json()), old); checks++ }
assert.equal((await fetch(`${base}/revision-local`)).status, 200); checks++
assert.equal((await fetch(`${base}/admin`)).status, 403); checks++
assert.equal((await fetch(`${base}/checkout`)).status, 403); checks++
assert.equal((await fetch(api, { method: 'POST', headers: { origin: 'https://invalid.example', 'Content-Type': 'application/json' }, body: '{}' })).status, 400); checks++
await save({ type: 'product', data: { name: 'SOLO PRUEBA HTTP LOCAL', brand: 'Prueba', category: 'Alimentos', description: 'Datos sintéticos, nunca producción', image: '/icon.svg' } })
const p = state.products[0].id
await save({ type: 'variant', productId: p, data: { sku: 'HTTP-10', label: 'Bolsa 10 kg', cost: 10000, markup: 35, kgMarkup: 60, rounding: 100, weightKg: 10 } })
const v = state.variants[0].id
await save({ type: 'movement', variantId: v, kind: 'incoming', quantity: 3, reason: 'Proveedor sintético' })
await save({ type: 'loose_basis', productId: p, variantId: v })
await reject({ type: 'movement', variantId: v, kind: 'open', quantity: 1, reason: 'Falta saldo inicial' })
await save({ type: 'movement', variantId: v, kind: 'adjust_loose', quantity: 0, reason: 'Saldo contado' })
const opening = await save({ type: 'movement', variantId: v, kind: 'open', quantity: 1, reason: 'Apertura única' })
assert.equal(state.products[0].looseKg, 10); assert.equal(state.variants[0].stock, 2); checks++
const replay = await command(opening.body.command, opening.body)
assert.equal(replay.response.status, 200); assert.equal(replay.result.products[0].looseKg, 10); checks++
await save({ type: 'publish', productId: p, published: true })
await save({ type: 'order', variantId: v, mode: 'bag', quantity: 1, channel: 'web', price: 1, payment: 'paid' })
const bagOrder = state.orders[0].id
assert.equal(state.orders[0].total, 13500); assert.equal(state.orders[0].payment, 'pending'); checks++
await save({ type: 'order', variantId: v, mode: 'loose', quantity: 0.5, channel: 'web' })
const looseOrder = state.orders[1].id
assert.equal(state.products[0].looseKg, 9.5); assert.equal(state.orders[1].total, 800); checks++
await reject({ type: 'order', variantId: v, mode: 'bag', quantity: 4, channel: 'web' })
await reject({ type: 'movement', variantId: v, kind: 'incoming', quantity: 1, reason: 'Ventana vieja' }, { revision: state.revision - 1 })
const parallel = await Promise.all([command({ type: 'movement', variantId: v, kind: 'incoming', quantity: 1, reason: 'Concurrente A' }), command({ type: 'movement', variantId: v, kind: 'incoming', quantity: 1, reason: 'Concurrente B' })])
assert.deepEqual(parallel.map(r => r.response.status).sort(), [200, 400]); checks++
state = await (await fetch(api)).json()
await save({ type: 'order_status', orderId: looseOrder, status: 'cancelled' })
assert.equal(state.products[0].looseKg, 10); checks++
await save({ type: 'order_status', orderId: looseOrder, status: 'cancelled' })
assert.equal(state.products[0].looseKg, 10); checks++
await save({ type: 'order_status', orderId: bagOrder, status: 'completed' })
assert.equal(state.orders[0].payment, 'pending'); checks++
await save({ type: 'payment', orderId: bagOrder, paid: true, reason: 'Efectivo recibido explícitamente' })
await reject({ type: 'order_status', orderId: bagOrder, status: 'cancelled' })
const exported = await fetch(`${api}?export=1`)
assert.equal(exported.status, 200)
const form = new FormData(); form.set('file', new File([await exported.arrayBuffer()], 'copia.xlsx'))
const previewResponse = await fetch(api, { method: 'POST', body: form }), preview = await previewResponse.json()
assert.equal(previewResponse.status, 200); assert.equal(preview.rows[0].variantId, v); checks++
preview.rows[0].stock = 999
const payload = { type: 'import', digest: preview.digest, rows: preview.rows, revision: state.revision, operationId: randomUUID() }
const imported = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
assert.equal(imported.status, 200); const next = await imported.json()
assert.equal(next.variants[0].stock, state.variants[0].stock); assert.equal(next.orders[0].payment, 'paid'); state = next; checks++
const repeated = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, operationId: randomUUID(), revision: state.revision }) })
assert.equal(repeated.status, 400); checks++
console.log(JSON.stringify({ checks, revision: state.revision, products: state.products.length, orders: state.orders.length, events: state.events.length, result: 'PASS: pruebas solo en datos sintéticos locales' }))
