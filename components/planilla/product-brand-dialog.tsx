'use client'

import {useId,useRef,useState} from 'react'
import type {SheetProduct} from '@/lib/planilla/model'
import {CenteredDialog} from './centered-dialog'
import {Field,buttonClass,secondaryClass} from './fields'

export function ProductBrandDialog({product,brands,busy,onSave,onClose}:{product:SheetProduct;brands:string[];busy:boolean;onSave:(brand:string,operationId:string)=>Promise<void>;onClose:()=>void}){
 const [brand,setBrand]=useState(product.brand),[error,setError]=useState('')
 const listId=useId(),saving=useRef(false),operation=useRef<{brand:string;id:string}|null>(null)
 async function submit(){
  if(busy||saving.current)return
  const value=brand.trim()
  if(value.length>200){setError('La marca puede tener hasta 200 caracteres.');return}
  if(operation.current?.brand!==value)operation.current={brand:value,id:crypto.randomUUID()}
  saving.current=true;setError('')
  try{await onSave(value,operation.current.id);onClose()}catch(e){setError(e instanceof Error?e.message:'No se pudo guardar la marca.')}finally{saving.current=false}
 }
 return <CenteredDialog title="Marca del producto" busy={busy} onClose={onClose}>
  <form className="grid gap-4" onSubmit={e=>{e.preventDefault();void submit()}}>
   <p className="text-sm">Producto: <strong>{product.name}</strong></p>
   <Field label="Marca" list={listId} maxLength={200} disabled={busy} value={brand} onChange={e=>setBrand(e.target.value)}/>
   <datalist id={listId}>{brands.map(name=><option key={name} value={name}/>)}</datalist>
   <p className="text-sm text-slate-600">Elegí una marca existente o escribí una nueva. Se aplica a este producto y todas sus presentaciones, sin cambiar sus precios ni stock. Dejá el campo vacío para quitar la marca.</p>
   {error?<p role="alert" className="text-sm text-red-700">{error}</p>:null}
   <footer className="flex justify-end gap-2 border-t pt-4"><button type="button" className={secondaryClass} disabled={busy} onClick={onClose}>Cancelar</button><button className={buttonClass} disabled={busy}>{busy?'Guardando…':'Guardar marca'}</button></footer>
  </form>
 </CenteredDialog>
}
