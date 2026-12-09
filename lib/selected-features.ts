import type {Product,Variant} from './types'
export function selectedFeatures(product:Product,selected?:Variant){
 if(!selected)return product.features
 const loose=selected.mode==='kg',features=product.features.filter(f=>!['Presentación','Peso','Venta'].includes(f.label))
 features.push({label:'Presentación',value:loose?'Suelto':selected.label})
 if(!loose&&selected.weightKg)features.push({label:'Peso',value:`${selected.weightKg.toLocaleString('es-AR')} kg`})
 features.push({label:'Venta',value:loose?'Por kilo o gramos':'Bolsa cerrada'})
 return features
}
