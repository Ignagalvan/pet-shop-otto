import {salePrice,loosePrice,type SheetState,type SheetCommand} from './model'
export function prepareLocalSale(state:SheetState,variantId:string,mode:'bag'|'loose',raw:string,unit:'kg'|'g'='kg'){
 const v=state.variants.find(v=>v.id===variantId),p=state.products.find(p=>p.id===v?.productId)
 if(!v||!p||p.archived)throw Error('Elegí un producto disponible.')
 const input=Number(raw.replace(',','.')),quantity=mode==='loose'&&unit==='g'?input/1000:input
 if(!raw.trim()||!Number.isFinite(quantity)||quantity<=0||quantity>1000000)throw Error('Ingresá una cantidad mayor que cero.')
 if(mode==='bag'&&!Number.isSafeInteger(quantity))throw Error('Las bolsas se venden por unidades enteras.')
 if(mode==='loose'&&Math.abs(quantity*1000-Math.round(quantity*1000))>1e-6)throw Error('Usá gramos enteros, por ejemplo 250 g o 0,250 kg.')
 if(mode==='bag'&&quantity>v.stock)throw Error('No alcanza el stock de bolsas cerradas.')
 if(mode==='loose'&&(!p.looseBasis||!v.weightKg||p.looseKg===null))throw Error('Primero habilitá el suelto y confirmá sus kilos disponibles.')
 if(mode==='loose'&&quantity>(p.looseKg??0))throw Error('No alcanzan los kilos abiertos. Abrí una bolsa antes de registrar esta venta.')
 const unitPrice=mode==='bag'?v.actualPackagePrice??salePrice(v):loosePrice(state,p)
 if(unitPrice===null||unitPrice<=0)throw Error('Completá el precio de venta del producto.')
 const total=Math.round(unitPrice*quantity*100)/100
 if(total>100000000)throw Error('El importe supera el máximo permitido.')
 const command:SheetCommand={type:'order',variantId,mode,quantity,channel:'local',reason:'Venta en el local registrada desde planilla'}
 return {command,total,unitPrice,quantity,closedAfter:mode==='bag'?v.stock-quantity:v.stock,looseAfter:mode==='loose'?Math.round(((p.looseKg??0)-quantity)*1000)/1000:p.looseKg??0}
}
