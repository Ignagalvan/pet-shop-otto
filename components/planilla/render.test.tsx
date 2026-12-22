import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { PlanillaWorkspace } from './workspace'
import { ImportReview } from './import-review'
import { emptySheet, type SheetState } from '@/lib/planilla/model'
import { AdminWorksheet } from './admin-worksheet'
import { PlanillaRow } from './table-row'
import { buildPageHref } from '@/components/admin/product-pagination'
vi.stubGlobal('React', React)
it('conserva la vista de fichas en filtros y paginación sin cambiar URLs de producción', () => {
  expect(buildPageHref('perro', 'publicados', 2, 'fichas')).toBe('/admin/productos?vista=fichas&q=perro&estado=publicados&pagina=2')
  expect(buildPageHref('', 'todos', 1)).toBe('/admin/productos')
})
afterEach(() => vi.restoreAllMocks())
it('abre la planilla integrada en vista normal con ampliación opcional', () => {
 const html = renderToStaticMarkup(<AdminWorksheet initial={emptySheet()} />)
 expect(html).toContain('aria-label="Planilla de Otto"')
 expect(html).toMatch(/aria-pressed="false"/)
 expect(html).toContain('Pantalla completa')
 expect(html).not.toContain('>Volver a vista normal<')
 expect(html).toContain('aria-label="Hojas del libro"')
})
it('presenta entorno aislado, navegación y alta sin depender de Supabase', () => {
  const html = renderToStaticMarkup(<PlanillaWorkspace initial={emptySheet()} />)
  expect(html).toContain('REVISIÓN LOCAL'); expect(html).toContain('Nuevo producto')
  expect(html).toContain('Pedidos de prueba'); expect(html).toContain('Descargar Excel actualizado')
  expect(html).not.toContain('supabase.co')
})
it('tabla tiene una fila alineada con columnas y acciones accesibles', () => {
  const state: SheetState = { ...emptySheet(), products: [{ id: 'p', name: 'Alimento adulto', brand: '', category: '', description: '', image: '', published: false, archived: false, looseKg: null, looseBasis: null }], variants: [{ id: 'v', productId: 'p', sku: 'AL-10', label: 'Bolsa 10 kg', cost: 10000, markup: 35, kgMarkup: 60, weightKg: 10, rounding: 100, stock: 3, sold: 0, opened: 0, incoming: 3 }] }
  const html = renderToStaticMarkup(<PlanillaWorkspace initial={state} />)
  expect(html).toContain('Editar fila'); expect(html).toContain('Stock / venta')
  expect(html).toContain('Alimento adulto'); expect(html).toContain('Stock cerrado disponible')
  expect(html.match(/<td /g)).toHaveLength(14)
})
it('confirmación de Excel está bloqueada sin aprobación explícita', () => {
  const html = renderToStaticMarkup(<ImportReview state={emptySheet()} preview={{ rows: [], digest: 'a'.repeat(64), warnings: ['No se reemplaza stock'], revision: 0 }} busy={false} commit={() => {}} close={() => {}} />)
  expect(html).toContain('Confirmar importación completa')
  expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Confirmar importación completa/)
})
it('la vista integrada conserva únicamente las 12 columnas originales A a L', () => {
  const state = emptySheet()
  const before = JSON.stringify(state)
  const html = renderToStaticMarkup(<AdminWorksheet initial={state} />)
  expect(html).toContain('STOCK Y PRECIO')
  expect(html).not.toContain('REDONDEAR A')
  expect(html).not.toContain('ACCIONES')
  expect(html).not.toContain('SUELTO DISPONIBLE')
  expect(html).not.toContain('Todas las columnas')
  expect(html).toContain('STOCK OTTO')
  expect(html).toContain('X KILO')
  expect(html.match(/scope="col"/g)).toHaveLength(12)
  expect(html).toContain('Número de fila')
  expect(html).not.toContain('min-w-[1650px]')
  expect(html).not.toContain('bg-primary text-xs text-white')
  expect(html).toContain('data-column="4"')
  expect(html).toContain('Exportar Excel')
  expect(html).toContain('/api/admin/planilla?export=full')
  expect(html).toContain('Fotos y publicación')
  expect(html).toContain('Distribución de la planilla')
  expect(html).toContain('Tamaño de letra de la planilla')
  expect(html).toContain('Cambiar / agregar marca')
  expect(html).toContain('/admin/productos?vista=fichas')
  expect(JSON.stringify(state)).toBe(before)
})
it('agrupa las acciones en cinco menús cerrados y deja la venta local como acceso directo', () => {
  const html = renderToStaticMarkup(<AdminWorksheet initial={emptySheet()} />)
  expect([...html.matchAll(/<details[^>]+data-dismiss-menu="true"[^>]*><summary[^>]*>([^<]+)/g)].map(m => m[1]))
    .toEqual(['Archivo','Hoja','Vista','Productos','Stock'])
  expect(html).not.toMatch(/<details[^>]+\sopen(?:=|\s|>)/)
  expect(html).toContain('Venta local</button>')
  for (const action of ['Nueva hoja / mes','Nuevo producto','Agregar presentación','Ingresó mercadería','Abrir bolsa','Corregir kilos','Protección de celdas']) {
    expect(html).toContain(action)
  }
})
it('ofrece edición directa accesible en celdas, sin convertir stock o venta en entradas libres', () => {
  const state: SheetState = { ...emptySheet(), products: [{ id: 'p', name: 'Alimento adulto', brand: '', category: '', description: '', image: '', published: false, archived: false, looseKg: null, looseBasis: null }], variants: [{ id: 'v', productId: 'p', sku: 'AL-10', label: 'Bolsa 10 kg', cost: 10000.5, markup: 35, kgMarkup: 60, weightKg: 10, rounding: 100, stock: 3, sold: 0, opened: 0, incoming: 3 }] }
  const html = renderToStaticMarkup(<table><tbody><PlanillaRow excel compact variant={state.variants[0]} state={state} busy={false} save={async () => true} stock={() => {}} details={() => {}} /></tbody></table>)
  expect(html).toContain('Editar costo de Bolsa 10 kg')
  expect(html).toContain('Editar recargo bolsa de Bolsa 10 kg')
  expect(html).toContain('Editar redondeo de Bolsa 10 kg')
  expect(html).toContain('/admin/productos/p')
  expect(html).not.toContain('<input')
  expect(html).toContain('13.600')
})
it('la hoja no mezcla fichas, etiquetas de publicación o botones de administración dentro de sus filas', () => {
  const state = emptySheet()
  state.products.push({id:'p',name:'Nuevo alimento',brand:'',category:'',description:'',image:'',published:false,archived:false,looseKg:null,looseBasis:null})
  const html = renderToStaticMarkup(<AdminWorksheet initial={state} />)
  expect(html).not.toContain('Productos por completar')
  expect(html).not.toContain('Agregar primera presentación')
  expect(html).not.toContain('Borrador')
  expect(html).not.toContain('Presentación / agrupar')
})
