import { describe, expect, it } from 'vitest'
import { applyCommand, emptySheet, loosePrice, salePrice, type SheetCommand, type SheetState } from './model'
function run(s: SheetState, c: SheetCommand, id = `operation-${s.revision + 1}`) { return applyCommand(s, c, id, s.revision) }
export function fixture() {
  let s = run(emptySheet(), { type: 'product', data: { name: 'Alimento adulto', brand: 'Prueba', category: 'Alimentos', description: 'Solo para pruebas aisladas', image: '/icon.svg' } }, 'product-0001')
  s = run(s, { type: 'variant', productId: 'product-0001', data: { sku: 'TEST-10', label: 'Bolsa 10 kg', cost: 10000, markup: 35, kgMarkup: 60, rounding: 100, weightKg: 10 } }, 'variant-0001')
  s = run(s, { type: 'variant', productId: 'product-0001', data: { sku: 'TEST-20', label: 'Bolsa 20 kg', cost: 18000, markup: 35, kgMarkup: 60, rounding: 100, weightKg: 20 } }, 'variant-0002')
  s = run(s, { type: 'movement', variantId: 'variant-0001', kind: 'incoming', quantity: 3, reason: 'Proveedor prueba' })
  s = run(s, { type: 'movement', variantId: 'variant-0002', kind: 'incoming', quantity: 2, reason: 'Proveedor prueba' })
  s = run(s, { type: 'loose_basis', productId: 'product-0001', variantId: 'variant-0001' })
  s = run(s, { type: 'movement', variantId: 'variant-0001', kind: 'adjust_loose', quantity: 0, reason: 'Conteo inicial confirmado' })
  return s
}
describe('Planilla: transacciones locales y dinero', () => {
  it('recalcula con recargo sobre costo y redondea hacia arriba', () => {
    expect(salePrice({ cost: 64510, markup: 35, kgMarkup: 60, rounding: 100, weightKg: 10 })).toBe(87100)
    expect(salePrice({ cost: 64510, markup: 35, kgMarkup: 60, rounding: 100, weightKg: 10 }, true)).toBe(10400)
    expect(salePrice({ cost: NaN, markup: 35, kgMarkup: 60, rounding: 100, weightKg: 10 })).toBeNull()
  })
  it('abrir bolsa transfiere stock, no registra venta ni cobro', () => {
    const s = run(fixture(), { type: 'movement', variantId: 'variant-0001', kind: 'open', quantity: 1, reason: 'Apertura de prueba' })
    expect(s.variants[0].stock).toBe(2); expect(s.products[0].looseKg).toBe(10)
    expect(s.variants[0].sold).toBe(0); expect(s.orders).toHaveLength(0)
  })
  it('no permite abrir sin saldo inicial confirmado', () => {
    const s = fixture(); s.products[0].looseKg = null
    expect(() => run(s, { type: 'movement', variantId: 'variant-0001', kind: 'open', quantity: 1, reason: 'Apertura de prueba' })).toThrow('saldo inicial')
  })
  it('dos pesos comparten un único saldo suelto', () => {
    let s = run(fixture(), { type: 'movement', variantId: 'variant-0001', kind: 'open', quantity: 1, reason: 'Apertura 10 kg' })
    s = run(s, { type: 'movement', variantId: 'variant-0002', kind: 'open', quantity: 1, reason: 'Apertura 20 kg' })
    expect(s.products[0].looseKg).toBe(30); expect(loosePrice(s, s.products[0])).toBe(1600)
  })
  it('reservar bolsa no consume suelto; comprar suelto no consume bolsas', () => {
    let s = run(fixture(), { type: 'movement', variantId: 'variant-0001', kind: 'open', quantity: 1, reason: 'Apertura 10 kg' })
    s = run(s, { type: 'publish', productId: 'product-0001', published: true })
    s = run(s, { type: 'order', variantId: 'variant-0001', mode: 'bag', quantity: 1, channel: 'web' })
    expect(s.variants[0].stock).toBe(1); expect(s.products[0].looseKg).toBe(10)
    s = run(s, { type: 'order', variantId: 'variant-0002', mode: 'loose', quantity: 0.125, channel: 'web' })
    expect(s.variants[1].stock).toBe(2); expect(s.products[0].looseKg).toBe(9.875)
    expect(s.orders[1].total).toBe(200); expect(s.orders.every(o => o.payment === 'pending')).toBe(true)
  })
  it('rechaza venta por encima de stock sin mutar ningún registro', () => {
    const s = fixture(), before = structuredClone(s)
    expect(() => run(s, { type: 'order', variantId: 'variant-0001', mode: 'bag', quantity: 4, channel: 'local' })).toThrow('suficientes')
    expect(s).toEqual(before)
  })
  it.each([0, -1, 0.0001, NaN, Infinity])('rechaza cantidad inválida %s', quantity => {
    expect(() => run(fixture(), { type: 'order', variantId: 'variant-0001', mode: 'loose', quantity, channel: 'local' })).toThrow()
  })
  it('rechaza fracciones de bolsa', () => {
    expect(() => run(fixture(), { type: 'order', variantId: 'variant-0001', mode: 'bag', quantity: 0.5, channel: 'local' })).toThrow('enteras')
  })
  it('un reintento no descuenta de nuevo y se acepta aunque la revisión ya avanzó', () => {
    const s = fixture(), c: SheetCommand = { type: 'movement', variantId: 'variant-0001', kind: 'incoming', quantity: 2, reason: 'Entrega proveedor' }
    const once = applyCommand(s, c, 'duplicate-0001', s.revision)
    expect(applyCommand(once, c, 'duplicate-0001', s.revision)).toBe(once)
    expect(once.variants[0].stock).toBe(5)
  })
  it('bloquea sobreescritura desde otra pestaña', () => {
    const s = fixture()
    expect(() => applyCommand(s, { type: 'archive', productId: s.products[0].id, archived: true }, 'stale-edit-1', s.revision - 1)).toThrow('otra ventana')
  })
  it('cancelar y reactivar restaura y reserva solo una vez', () => {
    let s = run(fixture(), { type: 'publish', productId: 'product-0001', published: true })
    s = run(s, { type: 'order', variantId: 'variant-0001', mode: 'bag', quantity: 2, channel: 'web' }, 'order-00001')
    s = run(s, { type: 'order_status', orderId: 'order-00001', status: 'cancelled' })
    expect(s.variants[0].stock).toBe(3)
    s = run(s, { type: 'order_status', orderId: 'order-00001', status: 'cancelled' })
    expect(s.variants[0].stock).toBe(3)
    s = run(s, { type: 'order_status', orderId: 'order-00001', status: 'reserved' })
    expect(s.variants[0].stock).toBe(1)
  })
  it('reactivar falla si entretanto se vendió el stock', () => {
    let s = run(fixture(), { type: 'publish', productId: 'product-0001', published: true })
    s = run(s, { type: 'order', variantId: 'variant-0001', mode: 'bag', quantity: 3, channel: 'web' }, 'order-00001')
    s = run(s, { type: 'order_status', orderId: 'order-00001', status: 'cancelled' })
    s = run(s, { type: 'order', variantId: 'variant-0001', mode: 'bag', quantity: 3, channel: 'local' })
    expect(() => run(s, { type: 'order_status', orderId: 'order-00001', status: 'reserved' })).toThrow('suficientes')
  })
  it('completar no descuenta nuevamente ni marca cobrado', () => {
    let s = run(fixture(), { type: 'publish', productId: 'product-0001', published: true })
    s = run(s, { type: 'order', variantId: 'variant-0001', mode: 'bag', quantity: 1, channel: 'web' }, 'order-00001')
    s = run(s, { type: 'order_status', orderId: 'order-00001', status: 'completed' })
    expect(s.variants[0].stock).toBe(2); expect(s.orders[0].payment).toBe('pending')
    expect(() => run(s, { type: 'order_status', orderId: 'order-00001', status: 'cancelled' })).toThrow('devolución')
  })
  it('cambio de costos conserva importes de pedidos anteriores', () => {
    let s = run(fixture(), { type: 'order', variantId: 'variant-0001', mode: 'bag', quantity: 1, channel: 'local' })
    s = run(s, { type: 'variant', productId: 'product-0001', id: 'variant-0001', data: { ...s.variants[0], cost: 20000 } })
    expect(s.orders[0].total).toBe(13500); expect(salePrice(s.variants[0])).toBe(27000)
    expect(s.orders[0].unitCost).toBe(10000)
  })
  it('agrupa presentaciones sin perder bolsas ni mezclar suelto', () => {
    let s = run(fixture(), { type: 'product', data: { name: 'Producto destino', brand: '', category: '', description: '', image: '' } }, 'product-0002')
    s = run(s, { type: 'move_variant', variantId: 'variant-0002', targetProductId: 'product-0002', reason: 'Agrupación manual de prueba' })
    expect(s.variants[1].stock).toBe(2); expect(s.variants[1].productId).toBe('product-0002')
    expect(s.products[0].looseKg).toBe(0); expect(s.products[1].looseKg).toBeNull()
    s.products[0].looseKg = 2
    expect(() => run(s, { type: 'move_variant', variantId: 'variant-0001', targetProductId: 'product-0002', reason: 'No mezclar suelto' })).toThrow('kilos sueltos')
  })
  it('no permite publicar incompleto, archivar con reservas ni duplicar códigos', () => {
    let s = fixture(); s.products[0].image = ''
    expect(() => run(s, { type: 'publish', productId: 'product-0001', published: true })).toThrow('foto')
    s = fixture(); s = run(s, { type: 'publish', productId: 'product-0001', published: true })
    s = run(s, { type: 'order', variantId: 'variant-0001', mode: 'bag', quantity: 1, channel: 'web' })
    expect(() => run(s, { type: 'archive', productId: 'product-0001', archived: true })).toThrow('pendientes')
    expect(() => run(s, { type: 'variant', productId: 'product-0001', data: { ...s.variants[0] } })).toThrow('código')
  })
})
