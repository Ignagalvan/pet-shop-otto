import { z } from 'zod'
import { MAX_PRODUCT_PRICE, roundingSteps } from '@/lib/product-pricing'

const amount = z.number().finite().min(0).max(1_000_000)
const money = z.number().finite().min(0).max(MAX_PRODUCT_PRICE)
const identifier = z.string().min(1).max(100)
const text = z.string().trim().min(1).max(300)
export const priceInput = z.object({
  cost: money, markup: z.number().min(0).max(10000),
  kgMarkup: z.number().min(0).max(10000),
  rounding: z.number().refine(n => roundingSteps.some(s => s === n)),
  weightKg: amount.positive().multipleOf(0.001).nullable(),
})
export type Prices = z.infer<typeof priceInput>
export type SheetProduct = {
  id: string; name: string; brand: string; category: string; description: string;
  image: string; published: boolean; archived: boolean;
  looseKg: number | null; looseBasis: string | null; actualLoosePrice?: number;
}
export type SheetVariant = Prices & {
  id: string; productId: string; sku: string; label: string; stock: number;
  incoming: number; sold: number; opened: number; actualPackagePrice?: number; actualKgPrice?: number;
}
export type SheetOrder = {
  id: string; variantId: string; mode: 'bag' | 'loose'; quantity: number;
  unitPrice: number; unitCost: number; total: number; status: 'reserved' | 'completed' | 'cancelled';
  payment: 'pending' | 'paid'; channel: 'web' | 'local'; createdAt: string;
}
export type SheetEvent = {
  id: string; at: string; kind: string; reason: string; productId?: string;
  before?: unknown; after?: unknown;
}
export type SheetState = {
  version: 1; revision: number; products: SheetProduct[]; variants: SheetVariant[];
  orders: SheetOrder[]; events: SheetEvent[]; operations: string[]; imports: string[];
}
export const emptySheet = (): SheetState => ({ version: 1, revision: 0, products: [], variants: [], orders: [], events: [], operations: [], imports: [] })
export const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
export const grams = (kg: number) => Math.round(kg * 1000)
const kg = (g: number) => g / 1000
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message) }
export function salePrice(v: Prices, loose = false) {
  if(!priceInput.safeParse(v).success||loose&&!v.weightKg)return null
  // Match worksheet_price: preserve peso markups to cents before cash rounding.
  const cents=Math.round(v.cost*100),margin=loose?v.kgMarkup:v.markup
  const gross=BigInt(cents+Math.round(cents*margin/100)),grams=BigInt(loose?Math.round(v.weightKg!*1000):1000)
  const divisor=BigInt(100*v.rounding)*grams,numerator=gross*BigInt(1000)
  const result=Number((numerator+divisor-BigInt(1))/divisor)*v.rounding
  return result<=MAX_PRODUCT_PRICE?result:null
}
export function loosePrice(state: SheetState, p: SheetProduct) {
  if (p.looseBasis && p.actualLoosePrice !== undefined) return p.actualLoosePrice
  const basis = state.variants.find(v => v.id === p.looseBasis && v.productId === p.id)
  return basis ? salePrice(basis, true) : null
}
export const productInput = z.object({ name: text, brand: z.string().trim().max(200), category: z.string().trim().max(100), description: z.string().max(5000), image: z.string().max(2000) })
const variantInput = priceInput.extend({ sku: text, label: text })
export const commandSchema = z.discriminatedUnion('type', [
  z.object({type:z.literal('create_product'),product:productInput,variant:variantInput,stock:z.number().int().min(0).max(1_000_000)}),
  z.object({type:z.literal('create_presentation'),productId:identifier,variant:variantInput,stock:z.number().int().min(0).max(1_000_000)}),
  z.object({ type: z.literal('product'), id: identifier.optional(), data: productInput }),
  z.object({ type: z.literal('variant'), id: identifier.optional(), productId: identifier, data: variantInput }),
  z.object({ type: z.literal('variant_label'), variantId: identifier, label: text }),
  z.object({ type: z.literal('variant_sale'), variantId: identifier, mode: z.enum(['bag','loose']), price: money }),
  z.object({ type: z.literal('publish'), productId: identifier, published: z.boolean() }),
  z.object({ type: z.literal('archive'), productId: identifier, archived: z.boolean() }),
  z.object({ type: z.literal('loose_basis'), productId: identifier, variantId: identifier.nullable() }),
  z.object({ type: z.literal('move_variant'), variantId: identifier, targetProductId: identifier, reason: z.string().trim().min(3).max(500) }),
  z.object({ type: z.literal('movement'), variantId: identifier, kind: z.enum(['incoming', 'open', 'adjust_bag', 'adjust_loose']), quantity: amount, reason: z.string().trim().min(3).max(500) }),
  z.object({ type: z.literal('order'), variantId: identifier, mode: z.enum(['bag', 'loose']), quantity: amount.positive(), channel: z.enum(['web', 'local']), reason: z.string().trim().max(500).optional() }),
  z.object({ type: z.literal('order_status'), orderId: identifier, status: z.enum(['reserved', 'completed', 'cancelled']) }),
  z.object({ type: z.literal('payment'), orderId: identifier, paid: z.boolean(), reason: z.string().trim().min(3).max(500) }),
])
export type SheetCommand = z.infer<typeof commandSchema>
export function publicationIssues(state: SheetState, p: SheetProduct): string[] {
  const issues: string[] = []
  if (!p.name.trim()) issues.push('Falta nombre')
  if (!p.image.trim()) issues.push('Falta foto')
  if (!p.description.trim()) issues.push('Falta descripción')
  if (!p.category.trim()) issues.push('Falta categoría')
  const variants = state.variants.filter(v => v.productId === p.id)
  if (!variants.length || variants.some(v => (salePrice(v) ?? 0) <= 0)) issues.push('Falta presentación con precio válido')
  if (p.looseBasis && (p.looseKg === null || (loosePrice(state, p) ?? 0) <= 0)) issues.push('Confirmá el saldo inicial y el precio del suelto')
  return issues
}
function product(state: SheetState, id: string) {
  const p = state.products.find(p => p.id === id); check(p, 'Producto no encontrado'); return p
}
function variant(state: SheetState, id: string) {
  const v = state.variants.find(v => v.id === id); check(v, 'Presentación no encontrada'); return v
}
function reserve(state: SheetState, order: SheetOrder, direction: 1 | -1) {
  const v = variant(state, order.variantId), p = product(state, v.productId)
  if (direction === 1) check(!p.archived, 'El producto está archivado')
  if (order.mode === 'bag') {
    check(Number.isInteger(order.quantity), 'Las bolsas se venden por unidades enteras')
    check(direction === -1 || v.stock >= order.quantity, 'No hay suficientes bolsas cerradas')
    v.stock -= direction * order.quantity
    v.sold += direction * order.quantity
  } else {
    check(p.looseBasis && p.looseKg !== null, 'Confirmá primero los kilos sueltos disponibles')
    check(direction === -1 || grams(p.looseKg) >= grams(order.quantity), 'No hay suficientes kilos sueltos')
    p.looseKg = kg(grams(p.looseKg) - direction * grams(order.quantity))
  }
}
// Pure transaction: validate a complete copy. The caller persists only on success.
export function applyCommand(input: SheetState, raw: SheetCommand, operationId: string, expectedRevision: number, at = new Date().toISOString()): SheetState {
  check(/^[a-zA-Z0-9-]{8,100}$/.test(operationId), 'Identificador de operación inválido')
  if (input.operations.includes(operationId)) return input
  check(input.revision === expectedRevision, 'Los datos cambiaron en otra ventana. Actualizá antes de guardar.')
  const cmd = commandSchema.parse(raw), state = structuredClone(input)
  const before = { products: input.products, variants: input.variants, orders: input.orders }
  let productId: string | undefined
  if (cmd.type === 'product') {
    if (cmd.id) Object.assign(product(state, cmd.id), cmd.data)
    else state.products.push({ ...cmd.data, id: operationId, published: false, archived: false, looseKg: null, looseBasis: null })
    productId = cmd.id ?? operationId
  } else if (cmd.type === 'variant') {
    const p = product(state, cmd.productId); productId = p.id
    check(!state.variants.some(v => normalize(v.sku) === normalize(cmd.data.sku) && v.id !== cmd.id), 'Ese código ya existe')
    check(salePrice(cmd.data) !== null, 'El precio calculado supera el máximo permitido')
    if (cmd.id) {
      const v = variant(state, cmd.id)
      check(v.productId === p.id, 'La presentación pertenece a otro producto')
      if (p.looseBasis === v.id) check(salePrice(cmd.data, true) !== null, 'El suelto requiere peso y precio válidos')
      Object.assign(v, cmd.data)
      if(v.actualPackagePrice!==undefined)v.actualPackagePrice=salePrice(v)??0
      if(v.actualKgPrice!==undefined)v.actualKgPrice=salePrice(v,true)??0
      if(p.looseBasis===v.id&&p.actualLoosePrice!==undefined)p.actualLoosePrice=salePrice(v,true)??0
    } else state.variants.push({ ...cmd.data, id: operationId, productId: p.id, stock: 0, incoming: 0, sold: 0, opened: 0 })
  } else if (cmd.type === 'variant_label') {
    const v = variant(state, cmd.variantId); v.label = cmd.label; productId = v.productId
  } else if (cmd.type === 'variant_sale') {
    const v = variant(state, cmd.variantId), p = product(state, v.productId); productId = p.id
    if(cmd.mode==='bag')v.actualPackagePrice=cmd.price
    else { v.actualKgPrice=cmd.price; if(p.looseBasis===v.id)p.actualLoosePrice=cmd.price }
  } else if (cmd.type === 'publish') {
    const p = product(state, cmd.productId); productId = p.id
    if (cmd.published) { check(!p.archived, 'Primero reactivá el producto'); check(!publicationIssues(state, p).length, publicationIssues(state, p).join('. ')) }
    p.published = cmd.published
  } else if (cmd.type === 'archive') {
    const p = product(state, cmd.productId); productId = p.id
    if (cmd.archived) check(!state.orders.some(o => o.status === 'reserved' && variant(state, o.variantId).productId === p.id), 'Hay pedidos pendientes: resolvelos antes de archivar')
    p.archived = cmd.archived
    if (cmd.archived) p.published = false
  } else if (cmd.type === 'loose_basis') {
    const p = product(state, cmd.productId); productId = p.id
    if (cmd.variantId) {
      const v = variant(state, cmd.variantId)
      check(v.productId === p.id && (salePrice(v, true) ?? 0) > 0, 'La base del suelto debe tener peso y precio válidos')
    } else check(!p.looseKg && !state.orders.some(o => o.status === 'reserved' && o.mode === 'loose' && variant(state, o.variantId).productId === p.id), 'No se puede deshabilitar el suelto con saldo o reservas')
    p.looseBasis = cmd.variantId
  } else if (cmd.type === 'move_variant') {
    const v = variant(state, cmd.variantId), source = product(state, v.productId), target = product(state, cmd.targetProductId)
    check(source.id !== target.id, 'La presentación ya pertenece a ese producto')
    check(!source.archived && !target.archived, 'No se agrupan productos archivados')
    check(!source.looseKg, 'El producto de origen tiene kilos sueltos. No se mezclan saldos automáticamente.')
    check(!state.orders.some(o => o.status === 'reserved' && variant(state, o.variantId).productId === source.id), 'Hay pedidos pendientes en el producto de origen')
    // A cancelled order may later be reactivated. Keep its original grouping stable.
    check(!state.orders.some(o => o.variantId === v.id), 'Esta presentación tiene pedidos: su vínculo debe conservarse para el historial')
    v.productId = target.id; productId = target.id
    if (source.looseBasis === v.id) source.looseBasis = null
    if (!state.variants.some(v => v.productId === source.id)) { source.archived = true; source.published = false }
  } else if (cmd.type === 'movement') {
    const v = variant(state, cmd.variantId), p = product(state, v.productId); productId = p.id
    check(!p.archived, 'Primero reactivá el producto')
    if (cmd.kind !== 'adjust_loose') check(Number.isInteger(cmd.quantity), 'Ingresá bolsas enteras')
    if (cmd.kind === 'incoming') { check(cmd.quantity > 0, 'La cantidad debe ser mayor que cero'); v.stock += cmd.quantity; v.incoming += cmd.quantity }
    if (cmd.kind === 'adjust_bag') v.stock = cmd.quantity
    if (cmd.kind === 'adjust_loose') { check(p.looseBasis, 'Primero habilitá la venta suelta'); check(grams(cmd.quantity) === cmd.quantity * 1000 || Math.abs(grams(cmd.quantity) - cmd.quantity * 1000) < 0.000001, 'Usá como máximo tres decimales'); p.looseKg = kg(grams(cmd.quantity)) }
    if (cmd.kind === 'open') {
      check(cmd.quantity > 0 && v.weightKg && p.looseBasis, 'Habilitá el suelto y el peso de la bolsa')
      check(p.looseKg !== null, 'Confirmá el saldo inicial suelto antes de abrir bolsas')
      check(v.stock >= cmd.quantity, 'No hay suficientes bolsas para abrir')
      v.stock -= cmd.quantity; v.opened += cmd.quantity
      p.looseKg = kg(grams(p.looseKg) + cmd.quantity * grams(v.weightKg))
    }
  } else if (cmd.type === 'order') {
    const v = variant(state, cmd.variantId), p = product(state, v.productId); productId = p.id
    if (cmd.channel === 'web') check(p.published && !p.archived, 'El producto no está publicado')
    check(grams(cmd.quantity) > 0 && Math.abs(grams(cmd.quantity) - cmd.quantity * 1000) < 0.000001, 'Usá cantidades de al menos 1 g y como máximo tres decimales')
    const unitPrice = cmd.mode === 'bag' ? v.actualPackagePrice ?? salePrice(v) : loosePrice(state, p)
    check(unitPrice && unitPrice > 0, 'El precio no es válido')
    const basis = state.variants.find(v => v.id === p.looseBasis)
    const unitCost = cmd.mode === 'bag' ? v.cost : basis && basis.weightKg ? basis.cost / basis.weightKg : 0
    const order: SheetOrder = { id: operationId, variantId: v.id, mode: cmd.mode, quantity: cmd.quantity, unitPrice, unitCost, total: Math.round(unitPrice * cmd.quantity * 100) / 100, channel: cmd.channel, status: cmd.channel === 'local' ? 'completed' : 'reserved', payment: 'pending', createdAt: at }
    reserve(state, order, 1); state.orders.push(order)
  } else if (cmd.type === 'order_status') {
    const o = state.orders.find(o => o.id === cmd.orderId); check(o, 'Pedido no encontrado')
    productId = variant(state, o.variantId).productId
    check(o.status !== 'completed' || cmd.status === 'completed', 'Una venta completada requiere un movimiento de devolución, no una cancelación')
    if (o.status !== cmd.status) {
      if (cmd.status === 'cancelled') reserve(state, o, -1)
      if (o.status === 'cancelled') { check(cmd.status === 'reserved', 'Reactivá antes de completar'); reserve(state, o, 1) }
      o.status = cmd.status
    }
  } else if (cmd.type === 'payment') {
    const o = state.orders.find(o => o.id === cmd.orderId); check(o, 'Pedido no encontrado')
    check(o.status !== 'cancelled', 'No se registra un cobro en un pedido cancelado')
    o.payment = cmd.paid ? 'paid' : 'pending'; productId = variant(state, o.variantId).productId
  }
  check(state.variants.every(v => Number.isSafeInteger(v.stock) && v.stock >= 0 && v.stock <= 1_000_000), 'El stock resultante está fuera de rango')
  check(state.products.every(p => p.looseKg === null || p.looseKg >= 0 && p.looseKg <= 1_000_000), 'Los kilos resultantes están fuera de rango')
  // Metadata/price edits cannot silently leave a published product invalid.
  for (const p of state.products) if (p.published) check(!publicationIssues(state, p).length, 'Despublicá antes de quitar datos necesarios para la venta')
  const sourceProductId = cmd.type === 'move_variant' ? input.variants.find(v => v.id === cmd.variantId)?.productId : undefined
  const affected = (id: string) => id === productId || Boolean(sourceProductId && id === sourceProductId)
  state.events.push({ id: operationId, at, kind: cmd.type === 'movement' ? cmd.kind : cmd.type, reason: 'reason' in cmd && cmd.reason ? cmd.reason : cmd.type, productId,
    before: { products: before.products.filter(p => affected(p.id)), variants: before.variants.filter(v => affected(v.productId)), orders: before.orders.filter(o => ('orderId' in cmd && o.id === cmd.orderId)) },
    after: { products: state.products.filter(p => affected(p.id)), variants: state.variants.filter(v => affected(v.productId)), orders: state.orders.filter(o => o.id === operationId || 'orderId' in cmd && o.id === cmd.orderId) } })
  state.operations.push(operationId); state.revision++
  return state
}
