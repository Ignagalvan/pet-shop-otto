'use client'
import {useEffect,useRef,useState} from 'react'
import {commandSchema,type Prices,type SheetCommand,type SheetState} from '@/lib/planilla/model'
import {referenceProductLabel} from '@/lib/planilla/reference-layout'
import {CenteredDialog} from './centered-dialog'
import {Field,PricingFields,fieldClass,buttonClass,secondaryClass} from './fields'

export function CatalogItemDialog({state,mode,initialProductId,busy,onApply,onClose}:{state:SheetState;mode:'product'|'presentation';initialProductId?:string;busy:boolean;onApply:(command:SheetCommand,operationId:string)=>Promise<void>;onClose:()=>void}){
 const [product,setProduct]=useState({name:'',brand:'',category:'',description:'',image:''})
 const [categories,setCategories]=useState<string[]>([])
 const [productId,setProductId]=useState(initialProductId??''),[sku,setSku]=useState(''),[label,setLabel]=useState(''),[stock,setStock]=useState('0'),[error,setError]=useState('')
 useEffect(()=>{let live=true;void fetch('/api/admin/planilla?metadata=1',{cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error);if(live)setCategories(d.categories)}).catch(e=>{if(live)setError(String(e))});return()=>{live=false}},[])
 const [prices,setPrices]=useState<Prices>({cost:0,markup:35,kgMarkup:60,rounding:100,weightKg:null})
 const operation=useRef<{payload:string;id:string}|null>(null),saving=useRef(false)
 async function submit(){
  if(busy||saving.current)return
  const parsed=commandSchema.safeParse(mode==='product'?{type:'create_product',product,variant:{...prices,sku,label},stock:Number(stock)}:{type:'create_presentation',productId,variant:{...prices,sku,label},stock:Number(stock)})
  if(!parsed.success){setError('Revisá nombre, código, presentación, precios y stock inicial. El stock debe ser entero; el peso se expresa en kilos.');return}
  if(state.variants.some(v=>v.sku.trim().toUpperCase()===sku.trim().toUpperCase())){setError('Ese código ya pertenece a una presentación. Usá otro código.');return}
  const payload=JSON.stringify(parsed.data)
  if(operation.current?.payload!==payload)operation.current={payload,id:crypto.randomUUID()}
  saving.current=true;setError('')
  try{await onApply(parsed.data,operation.current.id);onClose()}catch(e){setError(e instanceof Error?e.message:'No se pudo guardar. Podés reintentar sin duplicar el alta.')}finally{saving.current=false}
 }
 return <CenteredDialog title={mode==='product'?'Nuevo producto':'Agregar presentación'} busy={busy} onClose={onClose}>
  <form onSubmit={e=>{e.preventDefault();void submit()}} className="grid gap-4">
   <fieldset disabled={busy} className="grid min-w-0 gap-4">
    {mode==='product'?<><Field label="Nombre del producto (sin peso)" required minLength={2} maxLength={180} value={product.name} onChange={e=>setProduct({...product,name:e.target.value})}/><div className="grid gap-3 sm:grid-cols-2"><Field label="Marca" maxLength={200} value={product.brand} onChange={e=>setProduct({...product,brand:e.target.value})}/><label className="grid gap-1 text-xs font-bold text-slate-600">Categoría<select className={fieldClass} value={product.category} onChange={e=>setProduct({...product,category:e.target.value})}><option value="">Completar después</option>{categories.map(name=><option key={name} value={name}>{name}</option>)}</select></label></div><label className="grid gap-1 text-sm">Descripción<textarea className={fieldClass} rows={2} maxLength={5000} value={product.description} onChange={e=>setProduct({...product,description:e.target.value})}/></label></>:<label className="grid gap-1 text-sm">Producto al que pertenece<select className={fieldClass} required value={productId} onChange={e=>setProductId(e.target.value)}><option value="">Elegí el producto</option>{state.products.filter(p=>!p.archived).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    {mode==='product'?<label className="grid gap-1 text-sm">Elegir una marca existente<select className={fieldClass} value="" onChange={e=>setProduct({...product,brand:e.target.value})}><option value="">O escribí una nueva en Marca</option>{[...new Set(state.products.map(p=>p.brand).filter(Boolean))].sort().map(name=><option key={name} value={name}>{name}</option>)}</select></label>:null}
    <div className="grid gap-3 sm:grid-cols-2"><Field label="Código único" required maxLength={300} value={sku} onChange={e=>setSku(e.target.value)}/><Field label="Presentación (ej.: Bolsa 1 kg)" required maxLength={300} value={label} onChange={e=>setLabel(e.target.value)}/></div>
    {label.trim()?<p className="rounded-lg bg-blue-50 p-3 text-sm">Nombre en la planilla: <strong>{referenceProductLabel(mode==='product'?product:state.products.find(p=>p.id===productId)??{name:''},{label})}</strong></p>:null}
    <div className="[&>div]:lg:grid-cols-3"><PricingFields value={prices} change={setPrices}/></div>
    <Field label="Stock inicial cerrado (bolsas / unidades)" required type="number" min="0" max="1000000" step="1" value={stock} onChange={e=>setStock(e.target.value)}/>
   </fieldset>
   <p className="text-sm text-slate-600">Se guarda el alta completa, con su presentación y stock inicial. {mode==='product'?'Queda como borrador: completá fotos y mascotas desde Fotos y publicación antes de publicarlo.':'Se agrega al producto elegido; no modifica sus otras presentaciones ni suma kilos abiertos.'} Para vender suelto, usá después Abrir bolsa.</p>
   {error?<p role="alert" className="text-sm text-red-700">{error}</p>:null}
   <footer className="flex justify-end gap-2 border-t pt-4"><button type="button" className={secondaryClass} disabled={busy} onClick={onClose}>Cancelar</button><button className={buttonClass} disabled={busy}>{busy?'Guardando…':mode==='product'?'Crear producto':'Agregar presentación'}</button></footer>
  </form>
 </CenteredDialog>
}
