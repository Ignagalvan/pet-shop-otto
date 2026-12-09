import { z } from 'zod'
import { normalize, priceInput, salePrice, type SheetState } from './model'
export const importRowSchema = priceInput.extend({
  row: z.number().int().positive(), name: z.string().trim().min(1).max(300), sku: z.string().trim().min(1).max(300), label: z.string().trim().min(1).max(300),
  variantId: z.string().max(100), productId: z.string().max(100), targetProductId: z.string().max(100), confirmedMatch: z.boolean(),
  stock: z.number().int().min(0).max(1_000_000), sellsLoose: z.boolean(), resolved: z.boolean(), brand: z.string().max(200), category: z.string().max(100), description: z.string().max(5000), image: z.string().max(2000),
})
export type ImportRow = z.infer<typeof importRowSchema> & { sourceIssues: string[] }
export type ImportPreview = { rows: ImportRow[]; digest: string; warnings: string[]; revision: number }
export function rowProblems(row: ImportRow, state: SheetState, rows: ImportRow[]): string[] {
  const errors: string[] = []
  const result = importRowSchema.safeParse(row)
  if (!result.success) errors.push(...result.error.issues.map(e => `${e.path.join('.')}: valor inválido (${e.message})`))
  if (!row.resolved) errors.push('Revisá los errores de origen y confirmá los valores corregidos')
  if (!row.confirmedMatch) errors.push('Confirmá la vinculación con el producto')
  if (rows.some(r => r.row !== row.row && (normalize(r.sku) === normalize(row.sku) || Boolean(r.variantId && r.variantId === row.variantId)))) errors.push('Código duplicado en el archivo')
  if (state.variants.some(v => normalize(v.sku) === normalize(row.sku) && v.id !== row.variantId)) errors.push('El código pertenece a otra presentación')
  const v = state.variants.find(v => v.id === row.variantId)
  if (row.variantId && !v) errors.push('Presentación desconocida')
  if (v && row.productId && row.productId !== v.productId) errors.push('El código de producto no coincide')
  if (!v && row.productId) errors.push('No se puede usar un código de producto de otro archivo: seleccioná un producto de esta planilla')
  const targetRow = row.targetProductId.startsWith('row:') ? rows.find(r => `row:${r.row}` === row.targetProductId) : undefined
  if (row.targetProductId && !(targetRow && targetRow.row !== row.row && !targetRow.variantId && !targetRow.targetProductId) && !state.products.some(p => p.id === row.targetProductId && !p.archived)) errors.push('Producto de destino inválido: elegí un producto o una fila nueva sin otro agrupamiento')
  if (v && row.targetProductId && v.productId !== row.targetProductId) errors.push('No se mueve una presentación existente a otro producto')
  if (v && state.products.find(p => p.id === v.productId)?.archived) errors.push('Reactivá el producto antes de actualizarlo')
  if (v && state.products.find(p => p.id === v.productId)?.published && (salePrice(row) ?? 0) <= 0) errors.push('Un producto publicado requiere un precio de venta mayor a cero')
  if (salePrice(row) === null) errors.push('Precio por bolsa fuera de rango')
  if (row.sellsLoose && (salePrice(row, true) ?? 0) <= 0) errors.push('Suelto requiere peso, costo y precio válidos')
  return errors
}
