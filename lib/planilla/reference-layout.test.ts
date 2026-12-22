import { expect, it } from 'vitest'
import { referenceHeadings, referenceRow } from './reference-layout'
import type { SheetProduct, SheetVariant } from './model'

const product: SheetProduct = { id:'p',name:'9 VIDAS',brand:'',category:'',description:'',image:'',published:false,archived:false,looseKg:0,looseBasis:null }
const variant: SheetVariant = { id:'v',productId:'p',sku:'9V-15',label:'9 VIDAS GATO 15KG SALMON Y ATUN',cost:59000,markup:35,kgMarkup:60,weightKg:15,rounding:100,stock:1,sold:2,opened:9,incoming:12,actualPackagePrice:79700 }
it('usa encabezados originales sin agregar ni renombrar columnas', () => {
  expect(referenceHeadings).toEqual(['','STOCK','PRECIO COMPRA','VALOR STOCK','% BOLSA','BOLSA  VENTA','% KILO','KILOS','VENTA X KILO','VENTAS BOLSAS','X KILO','INGRESO'])
})
it('identifica el producto aunque la presentación nueva se llame solo Bolsa 10 kg',()=>{
 expect(referenceRow({...product,name:'Alimento adulto'},{...variant,label:'Bolsa 10 kg'})[0]).toBe('Alimento adulto · Bolsa 10 kg')
})
it('una presentación de 1 kg no hereda el peso de 10 kg del nombre importado',()=>{
 expect(referenceRow({...product,name:'AGILITY GATO ADULTO10KG'},{...variant,label:'Bolsa 1 kg',weightKg:1})[0]).toBe('AGILITY GATO ADULTO · Bolsa 1 kg')
 expect(referenceRow({...product,name:'AGILITY GATO ADULTO 10 KG'},{...variant,label:'5 kg',weightKg:5})[0]).toBe('AGILITY GATO ADULTO · 5 kg')
})
it('respeta un nombre completo nuevo sin anteponer el nombre anterior',()=>{
 expect(referenceRow(product,{...variant,label:'Nombre corregido del alimento'})[0]).toBe('Nombre corregido del alimento')
})
it('mantiene el nombre completo, cantidades y orden de las 12 celdas sin modificar datos', () => {
  const before = JSON.stringify({product,variant})
  const row = referenceRow(product,variant)
  expect(row).toHaveLength(12)
  expect(row[0]).toBe('9 VIDAS GATO 15KG SALMON Y ATUN')
  expect(row[1]).toBe(1); expect(row[2]).toBe('$ 59.000,00')
  expect(row[4]).toBe('$ 20.650,00'); expect(row[5]).toBe('$ 79.700,00')
  expect(row.slice(9)).toEqual([2,9,12])
  expect(JSON.stringify({product,variant})).toBe(before)
})
it('previsualiza cambios conservando redondeo y precio guardado hasta confirmar', () => {
  expect(referenceRow(product,variant,{...variant,cost:10000.5})[5]).toBe('$ 13.600,00')
  expect(referenceRow(product,variant)[5]).toBe('$ 79.700,00')
  expect(referenceRow(product,{...variant,weightKg:null})[8]).toBe('—')
})
