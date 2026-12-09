import { expect, it } from 'vitest'
import { productDisplay, sheetMoney } from './display'
import type { SheetProduct, SheetVariant } from './model'
it('separa alimento y bolsa sin repetir el mismo nombre o código', () => {
  const name = '9 VIDAS GATO 15KG SALMON Y ATUN'
  const p = {name} as SheetProduct, v = {label:name,sku:name,weightKg:15} as SheetVariant
  expect(productDisplay(p,v)).toEqual({title:'9 VIDAS GATO SALMON Y ATUN',presentation:'Bolsa de 15 kg',sku:null})
  expect(p.name).toBe(name)
})
it('mantiene códigos reales cortos y distingue unidades sin peso', () => {
  const p = {name:'Comedero grande'} as SheetProduct, v = {label:'Comedero grande',sku:'ACC-42',weightKg:null} as SheetVariant
  expect(productDisplay(p,v)).toEqual({title:'Comedero grande',presentation:'Por unidad',sku:'ACC-42'})
})
it('no fuerza centavos cero ni convierte datos inválidos a precio cero', () => {
  expect(sheetMoney(64510)).toBe('$ 64.510')
  expect(sheetMoney(12.5)).toBe('$ 12,5')
  expect(sheetMoney(null)).toBe('Sin configurar')
})
it('no confunde bolsas cuyo peso falta en el Excel con productos por unidad', () => {
  const name = 'AGILITY DERMA CONTROL 15KG'
  const v = {label:name,sku:name,weightKg:null} as SheetVariant
  expect(productDisplay({name} as SheetProduct,v).presentation).toBe('15KG · peso por confirmar')
  expect(v.weightKg).toBeNull()
})
