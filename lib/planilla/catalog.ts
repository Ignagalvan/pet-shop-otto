import {productInput,type SheetCommand,type SheetState} from './model'

/** Build from the latest snapshot, never a stale copy of description/category. */
export function productBrandCommand(state:SheetState,productId:string,brand:string):SheetCommand{
 const product=state.products.find(p=>p.id===productId&&!p.archived)
 if(!product)throw Error('El producto ya no está disponible. Actualizá la planilla.')
 return {type:'product',id:product.id,data:productInput.parse({...product,brand})}
}
