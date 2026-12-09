import {it,expect} from 'vitest'
import {selectedFeatures} from './selected-features'
import type {Product} from './types'
it('las características corresponden a la bolsa elegida y nunca asignan ese peso al suelto',()=>{
 const p={features:[{label:'Marca',value:'Prueba'},{label:'Presentación',value:'10 kg'},{label:'Peso',value:'10 kg'}]} as Product
 expect(selectedFeatures(p,{id:'5',label:'Bolsa 5 kg',price:100,mode:'package',weightKg:5})).toContainEqual({label:'Peso',value:'5 kg'})
 const loose=selectedFeatures(p,{id:'kg',label:'Suelto',price:10,mode:'kg'});expect(loose).not.toContainEqual({label:'Peso',value:'10 kg'});expect(loose).toContainEqual({label:'Venta',value:'Por kilo o gramos'})
})
