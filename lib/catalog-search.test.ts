import {describe,it,expect} from 'vitest'
import {matchesCatalogSearch,normalizeCatalogSearch} from './catalog-search'
const product={name:'Alimento Gato Adulto',brand:'Agility',category:'Alimentación',description:'Salmón con proteínas'}
describe('buscador del catálogo',()=>{
 it('busca por nombre, marca y varias palabras, sin importar orden o mayúsculas',()=>{
  expect(matchesCatalogSearch(product,'AGILITY')).toBe(true)
  expect(matchesCatalogSearch(product,'gato agility')).toBe(true)
  expect(matchesCatalogSearch(product,'   agility   gato ')).toBe(true)
  expect(matchesCatalogSearch(product,'gato perro')).toBe(false)
 })
 it('tolera acentos y conserva todos los productos cuando se limpia',()=>{
  expect(matchesCatalogSearch(product,'salmon proteinas')).toBe(true)
  expect(matchesCatalogSearch(product,'alimentacion')).toBe(true)
  expect(matchesCatalogSearch(product,'')).toBe(true)
  expect(matchesCatalogSearch(product,'   ')).toBe(true)
  expect(normalizeCatalogSearch(' Aliméntación ')).toBe('alimentacion')
 })
 it('permite combinar búsqueda con filtros sin modificarlos',()=>{
  const rows=[{...product,pet:'gatos'},{...product,name:'Alimento Perro Adulto',pet:'perros'}]
  const pet='gatos'
  expect(rows.filter(p=>p.pet===pet&&matchesCatalogSearch(p,'Agility'))).toHaveLength(1)
  expect(rows.filter(p=>p.pet===pet&&matchesCatalogSearch(p,''))).toHaveLength(1)
  expect(rows.filter(p=>p.pet===pet&&matchesCatalogSearch(p,'inexistente'))).toHaveLength(0)
 })
})
