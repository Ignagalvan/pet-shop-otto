import ExcelJS from 'exceljs'
import { createHash } from 'node:crypto'
import { readOttoCell } from '@/lib/imports/formula-values'
import { normalize, productInput, publicationIssues, salePrice, type SheetState } from './model'
import { importRowSchema, rowProblems, type ImportRow, type ImportPreview } from './review'
export { importRowSchema } from './review'

const parseNumber = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v !== 'string' || !v.trim()) return null
  const n = Number(v.replace(/\$/g, '').replace(/\s/g, '').replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
const str = (v: unknown) => typeof v === 'string' ? v.trim() : ''
export async function inspectWorkbook(bytes: Uint8Array, state: SheetState): Promise<ImportPreview> {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(Buffer.from(bytes) as unknown as Parameters<typeof workbook.xlsx.load>[0])
  const sheet = workbook.getWorksheet('STOCK Y PRECIO')
  if (!sheet) throw new Error('Falta la hoja STOCK Y PRECIO')
  if (sheet.dimensions.bottom > 10000) throw new Error('El archivo supera las 10.000 filas permitidas')
  let header = 0
  sheet.eachRow((row, i) => { if (!header && normalize(str(readOttoCell(row.getCell(2))))) {
    if (normalize(str(readOttoCell(row.getCell(2)))) === 'STOCK' && normalize(str(readOttoCell(row.getCell(3)))).includes('PRECIO COMPRA')) header = i
  } })
  if (!header) throw new Error('No se encontraron los encabezados de OTTO')
  const exported = str(readOttoCell(sheet.getCell(header, 13))) === 'CODIGO PRESENTACION'
  const rows: ImportRow[] = []
  let notApplicableKgFormulas = 0
  let archivedRows = 0
  for (let i = header + 1; i <= sheet.dimensions.bottom; i++) {
    const row = sheet.getRow(i), read = (c: number) => readOttoCell(row.getCell(c))
    if (![1, 2, 3, 6, 10, 11, 12].some(c => row.getCell(c).value !== null && row.getCell(c).value !== undefined)) continue
    if (exported && (read(27) === true || read(27) === 1)) { archivedRows++; continue }
    const sourceIssues: string[] = []
    const name = str(read(1)), cost = parseNumber(read(3)), weight = parseNumber(read(8))
    const stock = parseNumber(read(2)), incoming = parseNumber(read(12)), sold = parseNumber(read(10)) ?? 0, opened = parseNumber(read(11)) ?? 0
    for (const c of [2, 3, 5, 6, 7, 8, 9, 10, 11, 12]) {
      const value = read(c)
      if (typeof value === 'string' && value.startsWith('#') || value && typeof value === 'object' && 'error' in value || row.getCell(c).type === ExcelJS.ValueType.Formula && value === null) {
        // Missing weight on a unit-only item legitimately has no per-kg price.
        if (c === 9 && !weight) { notApplicableKgFormulas++; continue }
        sourceIssues.push(`${row.getCell(c).address}: fórmula inválida o sin resultado verificable`)
      }
    }
    if (incoming !== null && stock !== null && Math.abs(incoming - sold - opened - stock) > 0.00001) sourceIssues.push('Stock no coincide con ingreso menos ventas y bolsas abiertas')
    if ([incoming, sold, opened].some(n => n !== null && (!Number.isInteger(n) || n < 0))) sourceIssues.push('Los contadores de bolsas deben ser enteros no negativos')
    if (stock === null) sourceIssues.push('Falta stock válido')
    if (cost === null) sourceIssues.push('Falta costo válido')
    const variantId = exported ? str(read(13)) : ''
    const existing = state.variants.find(v => v.id === variantId)
    const candidates = state.variants.filter(v => normalize(v.label) === normalize(name) || normalize(v.sku) === normalize(name))
    if (variantId && !existing) sourceIssues.push('Código de presentación desconocido: verificá el archivo de origen')
    const margin = (column: number) => {
      const markupAmount = parseNumber(read(column))
      if (cost && cost > 0 && markupAmount === null && (column === 5 || Boolean(weight && parseNumber(read(9))))) return -1
      return cost && cost > 0 ? Math.round((markupAmount ?? 0) / cost * 10000) / 100 : 0
    }
    const initial: ImportRow = {
      row: i, name: exported ? str(read(17)) || name : name, label: name,
      sku: exported ? str(read(28)) || name : name,
      variantId, productId: exported ? str(read(14)) : '', targetProductId: '',
      confirmedMatch: Boolean(existing) || !candidates.length,
      cost: cost ?? -1, markup: exported ? parseNumber(read(24)) ?? margin(5) : margin(5),
      kgMarkup: exported ? parseNumber(read(25)) ?? margin(7) : margin(7),
      rounding: exported ? parseNumber(read(16)) ?? 100 : 100,
      weightKg: weight === null || weight === 0 ? null : weight, stock: stock ?? -1,
      sellsLoose: exported ? read(23) === true || read(23) === 1 : Boolean(weight && weight > 0 && parseNumber(read(9)) !== null),
      resolved: !sourceIssues.length, sourceIssues,
      brand: exported ? str(read(19)) : '', category: exported ? str(read(20)) : '',
      description: exported ? str(read(18)) : '', image: exported ? str(read(21)) : '',
    }
    if (!variantId && candidates.length === 1) { initial.variantId = candidates[0].id; initial.productId = candidates[0].productId; initial.confirmedMatch = false }
    if (candidates.length > 1 && !variantId) initial.sourceIssues.push('Hay varias coincidencias. Elegí el código correcto.')
    rows.push(initial)
  }
  if (!rows.length) throw new Error('El archivo no contiene productos')
  return { rows, digest: createHash('sha256').update(bytes).digest('hex'), revision: state.revision,
    warnings: ['Solo se importa STOCK Y PRECIO. Las hojas de ventas, gastos e historial no se modifican.', 'El stock de presentaciones existentes nunca se reemplaza desde Excel. Usá movimientos para modificarlo.', 'X KILO cuenta bolsas abiertas históricamente, no kilos restantes. Los saldos sueltos iniciales se confirman por separado.', 'Los productos nuevos quedan sin publicar. Los precios se recalculan desde costo, porcentaje y redondeo.', ...(notApplicableKgFormulas ? [`${notApplicableKgFormulas} fórmulas de precio por kilo tienen error en artículos sin peso. Se muestran como «no aplica», no como precio cero. Revisá si alguno debería venderse suelto y completá su peso.`] : []), ...(archivedRows ? [`${archivedRows} filas archivadas se conservarán sin cambios en la app y se omiten de esta actualización.`] : [])] }
}
export function applyImport(input: SheetState, rows: ImportRow[], digest: string, operationId: string, expectedRevision: number): SheetState {
  if (input.operations.includes(operationId)) return input
  if (input.revision !== expectedRevision) throw new Error('Los datos cambiaron. Volvé a revisar el archivo antes de confirmar.')
  if (input.imports.includes(digest)) throw new Error('Este archivo ya fue importado. Descargá una copia actualizada para seguir trabajando.')
  if (!rows.length || rows.length > 5000) throw new Error('Cantidad de filas inválida')
  if (new Set(rows.map(r => r.row)).size !== rows.length) throw new Error('Hay números de fila repetidos')
  const errors = rows.flatMap(r => rowProblems(r, input, rows).map(e => `Fila ${r.row}: ${e}`))
  if (errors.length) throw new Error(errors.slice(0, 5).join('. '))
  const state = structuredClone(input)
  for (const r of rows.filter(r => !r.variantId && !r.targetProductId)) {
    state.products.push({ ...productInput.parse({ name: r.name, brand: r.brand, category: r.category, description: r.description, image: r.image }), id: `${operationId}-p-${r.row}`, published: false, archived: false, looseKg: null, looseBasis: null })
  }
  for (const raw of rows) {
    const r = importRowSchema.parse(raw), existing = state.variants.find(v => v.id === r.variantId)
    if (existing) {
      Object.assign(existing, { cost: r.cost, markup: r.markup, kgMarkup: r.kgMarkup, rounding: r.rounding, weightKg: r.weightKg, label: r.label, sku: r.sku })
      // Identity, stock, publication and metadata are deliberately not overwritten by stale files.
    } else {
      const productId = r.targetProductId.startsWith('row:') ? `${operationId}-p-${r.targetProductId.slice(4)}` : r.targetProductId || `${operationId}-p-${r.row}`, id = `${operationId}-v-${r.row}`
      state.variants.push({ id, productId, sku: r.sku, label: r.label, cost: r.cost, markup: r.markup, kgMarkup: r.kgMarkup, rounding: r.rounding, weightKg: r.weightKg, stock: r.stock, incoming: r.stock, sold: 0, opened: 0 })
      const p = state.products.find(p => p.id === productId)!
      if (r.sellsLoose && !p.looseBasis) p.looseBasis = id
    }
  }
  // Validate invariants, including published loose bases after price/weight changes.
  for (const p of state.products) if (p.looseBasis) {
    const base = state.variants.find(v => v.id === p.looseBasis)!
    if ((salePrice(base, true) ?? 0) <= 0) throw new Error('La importación dejaría un precio suelto inválido')
  }
  for (const p of state.products) if (p.published && publicationIssues(state, p).length) throw new Error('La importación dejaría un producto publicado incompleto. Despublicalo o corregí sus datos antes de importar.')
  state.events.push({ id: operationId, at: new Date().toISOString(), kind: 'import', reason: `Importación de ${rows.length} filas. Stock existente preservado.`, before: { variants: input.variants }, after: { variants: state.variants } })
  state.operations.push(operationId); state.imports.push(digest); state.revision++
  return state
}

// This is the application's Excel interchange format (not a second database).
export async function exportWorkbook(state: SheetState): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook(), sheet = workbook.addWorksheet('STOCK Y PRECIO')
  sheet.addRow(['Producto / presentación', 'STOCK', 'PRECIO COMPRA', 'VALOR STOCK', '% BOLSA', 'BOLSA VENTA', '% KILO', 'KILOS', 'VENTA X KILO', 'VENTAS BOLSAS', 'X KILO', 'INGRESO', 'CODIGO PRESENTACION', 'CODIGO PRODUCTO', 'SUELTO KG INFORMATIVO', 'REDONDEO', 'PRODUCTO BASE', 'DESCRIPCION', 'MARCA', 'CATEGORIA', 'FOTO', 'PUBLICADO', 'VENDE SUELTO', 'MARGEN BOLSA PORCENTAJE', 'MARGEN KILO PORCENTAJE', 'BASE SUELTO', 'ARCHIVADO', 'CODIGO'])
  state.variants.forEach(v => {
    const p = state.products.find(p => p.id === v.productId)!
    sheet.addRow([v.label, v.stock, v.cost, Math.round(v.stock * v.cost * 100) / 100, v.cost * v.markup / 100, v.actualPackagePrice ?? salePrice(v), v.cost * v.kgMarkup / 100, v.weightKg, p.actualLoosePrice ?? (v.weightKg ? salePrice(v, true) : null), v.sold, v.opened, v.stock + v.sold + v.opened, v.id, p.id, p.looseKg, v.rounding, p.name, p.description, p.brand, p.category, p.image, p.published, Boolean(p.looseBasis), v.markup, v.kgMarkup, p.looseBasis, p.archived, v.sku])
  })
  sheet.views = [{ state: 'frozen', ySplit: 1, xSplit: 1 }]
  sheet.autoFilter = { from: 'A1', to: 'AB1' }
  sheet.columns.forEach((c, i) => { c.width = i === 0 ? 48 : i >= 12 ? 24 : 18 })
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF174A7E' } }
  const notes = workbook.addWorksheet('LEEME')
  for (const text of ['Editá costo, porcentajes y redondeo. Los precios se recalculan al importar.', 'No cambies los códigos de producto y presentación. Para agregar una fila nueva dejalos vacíos y completá CODIGO con un código único.', 'El stock existente y los kilos sueltos son informativos: se cambian mediante movimientos dentro de la app.', 'INGRESO equivale al saldo disponible más ventas/reservas y bolsas abiertas desde el inicio del registro en la app. No reconstruye el historial anterior.', 'Las ventas y pedidos no se marcan pagados por importar Excel.', 'Los metadatos de productos existentes se editan en Productos; Excel actualiza sus costos y precios.']) notes.addRow([text])
  notes.getColumn(1).width = 125
  return new Uint8Array(await workbook.xlsx.writeBuffer())
}
