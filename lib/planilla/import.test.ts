import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { readFile, access } from 'node:fs/promises'
import { applyImport, exportWorkbook, inspectWorkbook } from './import'
import { rowProblems, type ImportRow } from './review'
import { emptySheet } from './model'
function row(patch: Partial<ImportRow> = {}): ImportRow { return { row: 10, name: 'Producto adulto', sku: 'P-10', label: 'Bolsa 10 kg', variantId: '', productId: '', targetProductId: '', confirmedMatch: true, cost: 10000, markup: 35, kgMarkup: 60, rounding: 100, weightKg: 10, stock: 3, sellsLoose: true, resolved: true, sourceIssues: [], brand: '', category: '', description: '', image: '', ...patch } }
const digest = 'a'.repeat(64)
describe('Revisión y conciliación Excel', () => {
  it('importe atómico: una fila inválida bloquea todo', () => {
    const state = emptySheet()
    expect(() => applyImport(state, [row(), row({ row: 11, sku: 'OTRO', cost: -1 })], digest, 'import-00001', 0)).toThrow('Fila 11')
    expect(state.variants).toHaveLength(0)
  })
  it('duplicados se bloquean, no se elige el primero', () => {
    const rows = [row(), row({ row: 11 })]
    expect(rowProblems(rows[0], emptySheet(), rows)).toContain('Código duplicado en el archivo')
  })
  it('nuevos borradores, stock cerrado inicial, suelto desconocido', () => {
    const s = applyImport(emptySheet(), [row()], digest, 'import-00001', 0)
    expect(s.products[0].published).toBe(false); expect(s.products[0].looseKg).toBeNull(); expect(s.variants[0].stock).toBe(3)
  })
  it('agrupa pesos nuevos solo mediante vínculo explícito y sin ciclos', () => {
    const rows = [row(), row({ row: 11, sku: 'P-20', label: 'Bolsa 20 kg', weightKg: 20, targetProductId: 'row:10' })]
    const s = applyImport(emptySheet(), rows, digest, 'import-00001', 0)
    expect(s.products).toHaveLength(1); expect(s.variants).toHaveLength(2)
    expect(s.variants[0].productId).toBe(s.variants[1].productId)
    rows[0].targetProductId = 'row:11'
    expect(() => applyImport(emptySheet(), rows, digest, 'import-00002', 0)).toThrow('destino')
  })
  it('reimportar actualiza precios, conserva stock, nombre, descripción y publicación', () => {
    const s = applyImport(emptySheet(), [row()], digest, 'import-00001', 0)
    s.variants[0].stock = 1; s.products[0].name = 'Nombre corregido'
    const next = applyImport(s, [row({ variantId: s.variants[0].id, productId: s.products[0].id, stock: 99, cost: 18000 })], 'b'.repeat(64), 'import-00002', s.revision)
    expect(next.variants[0].stock).toBe(1); expect(next.variants[0].cost).toBe(18000)
    expect(next.products[0].name).toBe('Nombre corregido'); expect(next.products[0].published).toBe(false)
  })
  it('no duplica archivo repetido y no elimina filas ausentes', () => {
    const s = applyImport(emptySheet(), [row(), row({ row: 11, sku: 'OTRO' })], digest, 'import-00001', 0)
    expect(() => applyImport(s, [row()], digest, 'import-00002', s.revision)).toThrow('ya fue importado')
    const next = applyImport(s, [row({ variantId: s.variants[0].id, productId: s.products[0].id })], 'b'.repeat(64), 'import-00002', s.revision)
    expect(next.variants).toHaveLength(2)
    expect(applyImport(next, [], digest, 'import-00002', 0)).toBe(next)
  })
  it('sin código pide confirmar coincidencia; no ignora filas con nombre faltante', async () => {
    const w = new ExcelJS.Workbook(), s = w.addWorksheet('STOCK Y PRECIO')
    s.addRow(['', 'STOCK', 'PRECIO COMPRA']); s.addRow(['', 2, 1000]); s.addRow(['Producto', 1, 1000, 1000, 350, 1350, 600, 10, 160, 0, 0, 1])
    const parsed = await inspectWorkbook(new Uint8Array(await w.xlsx.writeBuffer()), emptySheet())
    expect(parsed.rows).toHaveLength(2)
    expect(rowProblems(parsed.rows[0], emptySheet(), parsed.rows).length).toBeGreaterThan(0)
  })
  it('exportar y reimportar conserva códigos, pesos, costos y no pisa saldos', async () => {
    const s = applyImport(emptySheet(), [row()], digest, 'import-00001', 0)
    const preview = await inspectWorkbook(await exportWorkbook(s), s)
    expect(preview.rows[0].variantId).toBe(s.variants[0].id)
    expect(preview.rows[0].sku).toBe('P-10'); expect(preview.rows[0].markup).toBe(35)
    expect(rowProblems(preview.rows[0], s, preview.rows)).toEqual([])
    const next = applyImport(s, preview.rows, preview.digest, 'import-00002', s.revision)
    expect(next.variants).toEqual(s.variants)
  })
  it('errores cacheados de Excel se detectan y no se convierten a cero', async () => {
    const w = new ExcelJS.Workbook(), s = w.addWorksheet('STOCK Y PRECIO')
    s.addRow(['', 'STOCK', 'PRECIO COMPRA']); s.addRow(['Alimento', 1, 1000, 1000, 350, 1350, 600, 10, null, 0, 0, 1])
    s.getCell('I2').value = { formula: '(C2+G2)/H2', result: { error: '#DIV/0!' } }
    const preview = await inspectWorkbook(new Uint8Array(await w.xlsx.writeBuffer()), emptySheet())
    expect(preview.rows[0].resolved).toBe(false)
    expect(preview.rows[0].sourceIssues.join()).toContain('I2')
    s.getCell('H2').value = null
    const unitOnly = await inspectWorkbook(new Uint8Array(await w.xlsx.writeBuffer()), emptySheet())
    expect(unitOnly.rows[0].resolved).toBe(true)
    expect(unitOnly.warnings.join()).toContain('no aplica')
  })
  it('revisa el archivo real de referencia sin modificarlo', async () => {
    const file = 'C:/Users/ignad/.codex/codex-remote-attachments/019fa077-cf57-7510-81d3-c65ce65dcfc9/1E033D0A-5A02-4CEC-A0D3-4AA92E66A09D/1-OTTO-.xlsx'
    try { await access(file) } catch { return }
    const bytes = await readFile(file), parsed = await inspectWorkbook(bytes, emptySheet())
    expect(parsed.rows.length).toBeGreaterThan(300)
    const agility = parsed.rows.find(r => r.label === 'AGILITY GATO ADULTO 10KG')!
    expect(agility.cost).toBe(64510); expect(agility.stock).toBe(1)
    expect(agility.markup).toBe(35); expect(agility.kgMarkup).toBe(60)
    console.log(JSON.stringify({ referenceRows: parsed.rows.length, blockedRows: parsed.rows.filter(r => rowProblems(r, emptySheet(), parsed.rows).length).length, examples: parsed.rows.filter(r => rowProblems(r, emptySheet(), parsed.rows).length).slice(0, 3).map(r => ({ row: r.row, issues: rowProblems(r, emptySheet(), parsed.rows), source: r.sourceIssues })) }))
    expect(await readFile(file)).toEqual(bytes)
  })
})
