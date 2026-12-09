import { normalize, type SheetProduct, type SheetVariant } from './model'

// Presentation is a display label, never an identity/matching or stock rule.
export function productDisplay(p: SheetProduct, v: SheetVariant) {
  const title = p.name.replace(/\b\d+(?:[.,]\d+)?\s*(?:kgs?|grs?|g)\b/gi, '').replace(/\s+/g, ' ').trim() || p.name
  const labelWeight = `${v.label} ${p.name}`.match(/\b\d+(?:[.,]\d+)?\s*(?:kgs?|grs?|g)\b/i)?.[0]
  // A label is not sufficient evidence to open a bag or calculate its kg price.
  const presentation = v.weightKg ? `Bolsa de ${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 }).format(v.weightKg)} kg` : normalize(v.label) !== normalize(p.name) ? v.label : labelWeight ? `${labelWeight} · peso por confirmar` : 'Por unidad'
  const sku = v.sku.length <= 40 && !/^[a-f0-9-]{36}$/i.test(v.sku) && ![p.name, v.label, title].some(name => normalize(name) === normalize(v.sku)) ? v.sku : null
  return { title, presentation, sku }
}
export function sheetMoney(value: number | null) {
  return value === null || !Number.isFinite(value) ? 'Sin configurar' : new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value).replace(/\s/g, ' ')
}
