import {expect,it} from 'vitest'
import {applyCommand,emptySheet,type SheetCommand} from './model'
it('permite precio final manual y renombrar sin cambiar precio ni stock',()=>{
 let state=emptySheet(),sequence=0
 const run=(command:SheetCommand)=>state=applyCommand(state,command,`manual-${++sequence}`,state.revision)
 run({type:'product',data:{name:'Alimento',brand:'',category:'',description:'',image:''}})
 const productId=state.products[0].id
 run({type:'variant',productId,data:{sku:'B-10',label:'Bolsa 10kg',cost:10000,markup:35,kgMarkup:60,rounding:100,weightKg:10}})
 const variantId=state.variants[0].id
 run({type:'loose_basis',productId,variantId})
 run({type:'movement',variantId,kind:'incoming',quantity:3,reason:'Prueba de ingreso'})
 run({type:'variant_sale',variantId,mode:'bag',price:14550.5})
 run({type:'variant_sale',variantId,mode:'loose',price:1455.25})
 run({type:'variant_label',variantId,label:'Nombre corregido'})
 expect(state.variants[0].actualPackagePrice).toBe(14550.5)
 expect(state.products[0].actualLoosePrice).toBe(1455.25)
 expect(state.variants[0].stock).toBe(3)
 run({type:'order',variantId,mode:'bag',quantity:1,channel:'local'})
 expect(state.orders[0].total).toBe(14550.5)
 const v=state.variants[0]
 run({type:'variant',id:variantId,productId,data:{...v,cost:12000}})
 expect(state.variants[0].actualPackagePrice).toBe(16200)
 expect(state.products[0].actualLoosePrice).toBe(2000)
})
