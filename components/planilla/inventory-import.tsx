'use client'
import {useRef,useState} from 'react'
import type {SheetState} from '@/lib/planilla/model'
import type {ImportPreview,ImportRow} from '@/lib/planilla/review'
import {ImportReview} from './import-review'
export function InventoryImport({disabled,done,onBusyChange}:{disabled:boolean;done:()=>void;onBusyChange?:(busy:boolean)=>void}){
 const [state,setState]=useState<SheetState|null>(null),[preview,setPreview]=useState<ImportPreview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const input=useRef<HTMLInputElement>(null),operation=useRef<{payload:string;id:string}|null>(null)
 function markBusy(value:boolean){setBusy(value);onBusyChange?.(value)}
 async function inspect(file?:File){if(!file)return;markBusy(true);setError('');try{
  const response=await fetch('/api/admin/planilla',{cache:'no-store'}),snapshot=await response.json();if(!response.ok)throw Error(snapshot.error)
  const form=new FormData();form.set('file',file);const r=await fetch('/api/admin/planilla',{method:'POST',body:form}),data=await r.json();if(!r.ok)throw Error(data.error)
  setState(snapshot);setPreview(data);operation.current=null
 }catch(e){setError(String(e))}finally{markBusy(false);if(input.current)input.current.value=''}}
 async function commit(rows:ImportRow[]){if(!preview||busy)return;markBusy(true);setError('');const payload=JSON.stringify({type:'import',digest:preview.digest,rows,revision:preview.revision});if(!operation.current||operation.current.payload!==payload)operation.current={payload,id:crypto.randomUUID()};try{
  const r=await fetch('/api/admin/planilla',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...JSON.parse(payload),operationId:operation.current.id})}),data=await r.json();if(!r.ok)throw Error(data.error)
  setState(data);setPreview(null);window.dispatchEvent(new Event('otto-stock-changed'));done()
 }catch(e){setError(String(e))}finally{markBusy(false)}}
 return <div><button disabled={busy||disabled} onClick={()=>input.current?.click()}>Cargar productos al stock</button><span> Requiere la hoja “STOCK Y PRECIO” y las columnas de OTTO. Se revisan los productos antes de confirmar.</span><input hidden type="file" accept=".xlsx" ref={input} aria-label="Archivo de productos para el inventario" onChange={e=>void inspect(e.target.files?.[0])}/>{error?<p role="alert">{error}</p>:null}{busy?<p role="status">Revisando archivo…</p>:null}{preview&&state?<ImportReview state={state} preview={preview} busy={busy||disabled} commit={rows=>void commit(rows)} close={()=>{if(!busy)setPreview(null)}}/>:null}</div>
}
