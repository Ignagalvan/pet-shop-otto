import { normalize, salePrice, type Prices, type SheetProduct, type SheetVariant } from './model'

// STOCK Y PRECIO!A9:L9, in the client's workbook. A9 is intentionally blank.
export const referenceHeadings = ['', 'STOCK', 'PRECIO COMPRA', 'VALOR STOCK', '% BOLSA', 'BOLSA  VENTA', '% KILO', 'KILOS', 'VENTA X KILO', 'VENTAS BOLSAS', 'X KILO', 'INGRESO'] as const
export const referenceWidths = [362, 69, 120, 107, 106, 102, 97, 61, 110, 59, 53, 67]
export const referencePriceKeys = { 2: 'cost', 4: 'markup', 6: 'kgMarkup', 7: 'weightKg' } as const
export type ReferencePriceKey = typeof referencePriceKeys[keyof typeof referencePriceKeys]
export const referencePriceLabels: Record<ReferencePriceKey, string> = { cost: 'Precio compra', markup: 'Recargo bolsa (%)', kgMarkup: 'Recargo kilo (%)', weightKg: 'Kilos por bolsa' }
const money = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2, maximumFractionDigits: 2 })
export function referenceMoney(value: number | null) { return value === null || !Number.isFinite(value) ? '—' : money.format(value).replace(/\s/g, ' ') }
export function referenceProductLabel(product:SheetProduct,variant:SheetVariant){
  const label=variant.label.trim(),name=product.name.trim()
  return !label?name:normalize(label).includes(normalize(name))?label:`${name} · ${label}`
}
export function referenceRow(product: SheetProduct, variant: SheetVariant, draft?: Prices) {
  const v = draft ?? variant
  return [
    referenceProductLabel(product,variant),
    variant.stock,
    referenceMoney(v.cost),
    referenceMoney(variant.stock * v.cost),
    referenceMoney(v.cost * v.markup / 100),
    referenceMoney(draft ? salePrice(v) : variant.actualPackagePrice ?? salePrice(v)),
    referenceMoney(v.cost * v.kgMarkup / 100),
    v.weightKg ?? '',
    referenceMoney(draft ? salePrice(v, true) : product.looseBasis === variant.id && (product.actualLoosePrice ?? 0) > 0 ? product.actualLoosePrice! : variant.actualKgPrice ?? salePrice(v, true)),
    variant.sold, variant.opened, variant.incoming,
  ]
}
