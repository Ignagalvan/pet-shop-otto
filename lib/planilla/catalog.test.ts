import {it,expect} from 'vitest'
import {emptySheet,applyCommand} from './model'
import {productBrandCommand} from './catalog'

it('cambia o agrega marca sin modificar stock, precios, nombre ni descripción actual',()=>{
 const state=emptySheet()
 state.products.push({id:'product-01',name:'Alimento',brand:'Anterior',category:'Alimentos',description:'Descripción actualizada en otra ventana',image:'foto.png',published:false,archived:false,looseKg:2,looseBasis:null})
 state.variants.push({id:'variant-01',productId:'product-01',sku:'BOLSA',label:'Bolsa 10 kg',weightKg:10,cost:10000,markup:35,kgMarkup:60,rounding:100,stock:6,sold:1,opened:2,incoming:9})
 const changed=applyCommand(state,productBrandCommand(state,'product-01',' Nueva marca '),'brand-change-01',0)
 expect(changed.products[0]).toEqual({...state.products[0],brand:'Nueva marca'})
 expect(changed.variants).toEqual(state.variants)
 expect(applyCommand(changed,productBrandCommand(changed,'product-01',''),'brand-change-02',1).products[0].brand).toBe('')
 expect(()=>productBrandCommand(state,'missing','Marca')).toThrow(/disponible/)
 expect(()=>productBrandCommand(state,'product-01','x'.repeat(201))).toThrow()
})
