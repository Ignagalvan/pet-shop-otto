'use client'
import Link from 'next/link'
import {Search,X} from 'lucide-react'
import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react'
import type {SheetState,SheetCommand} from '@/lib/planilla/model'
import {StockEditor,stockValue,stockLabels,editableColumns,type StockColumn} from '@/lib/planilla/stock-editor'
import {saveDraft,removeDraft,type SavedPending} from '@/lib/planilla/recovery'
import {referenceHeadings,referenceWidths,referenceRow,referenceMoney} from '@/lib/planilla/reference-layout'
import {selectedAddresses,stockCellKey} from '@/lib/planilla/cell-protection'
import {coordinates} from '@/lib/planilla/monthly'
import {CatalogItemDialog} from './catalog-item-dialog'
import {ProductBrandDialog} from './product-brand-dialog'
import {productBrandCommand} from '@/lib/planilla/catalog'
import {StockMovementDialog,type StockMovementKind} from './stock-movement-dialog'
import styles from './reference-sheet.module.css'
import {WorksheetMenu} from './worksheet-menu'
import toolbar from './worksheet-toolbar.module.css'
const api='/api/admin/planilla'
async function read(){const r=await fetch(api,{cache:'no-store'}),d=await r.json();if(!r.ok)throw Error(d.error);return d as SheetState}
export type StockHistoryControls={undo:()=>void;redo:()=>void;canUndo:boolean;canRedo:boolean;restore:(queue:SavedPending)=>void}
type Draft={variantId:string;column:StockColumn;raw:string;original:string;before:string|number|null;address:string}
export function ReferenceSheet({initial,onDirtyChange,onHistoryChange,active=true,owner}:{initial:SheetState;onDirtyChange?:(value:boolean)=>void;onHistoryChange?:(value:StockHistoryControls)=>void;active?:boolean;owner?:string}){
 const [editor]=useState(()=>new StockEditor(initial,{load:read,send:async batch=>{const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'cell_batch',...batch})}),d=await r.json();if(!r.ok)throw Error(d.error);return d}}))
 const snapshot=useSyncExternalStore(editor.subscribe,editor.getSnapshot,editor.getSnapshot),state=snapshot.data
 const [query,setQuery]=useState(''),[draft,setDraftState]=useState<Draft|null>(null),[focusId,setFocusId]=useState(''),[message,setMessage]=useState(''),[moving,setMoving]=useState(false),[movement,setMovement]=useState<StockMovementKind|null>(null)
 const [catalog,setCatalog]=useState<'product'|'presentation'|null>(null)
 const [brandProductId,setBrandProductId]=useState<string|null>(null),[brandFilter,setBrandFilter]=useState('')
 const [protection,setProtection]=useState<{revision:number;cells:string[]}|null>(null),[protecting,setProtecting]=useState(false),[range,setRange]=useState('A10'),[protectBusy,setProtectBusy]=useState(false)
 const locked=new Set(protection?.cells??[])
 useEffect(()=>{
  if(!protecting)return
  const close=(event:MouseEvent)=>{if(event.target instanceof Element&&!event.target.closest('[data-stock-protection-surface]'))setProtecting(false)}
  const key=(event:KeyboardEvent)=>{if(event.key==='Escape'&&!document.querySelector('dialog[open]')){event.preventDefault();setProtecting(false)}}
  document.addEventListener('click',close);document.addEventListener('keydown',key)
  return()=>{document.removeEventListener('click',close);document.removeEventListener('keydown',key)}
 },[protecting])
 useEffect(()=>{let live=true;const load=async()=>{try{const r=await fetch(api+'/proteccion',{cache:'no-store'}),d=await r.json();if(!r.ok)throw Error(d.error);if(live)setProtection(old=>!old||d.revision>=old.revision?d:old)}catch(e){if(live)setMessage(String(e))}};void load();const timer=setInterval(()=>void load(),5000);return()=>{live=false;clearInterval(timer)}},[])
 const draftRef=useRef<Draft|null>(null)
 const [recoveryId]=useState(()=>crypto.randomUUID())
 const persist=useCallback(()=>{if(!owner)return;try{const queue=editor.getRecovery(),draft=draftRef.current;if(draft&&draft.raw!==draft.original)queue.push({edit:{variantId:draft.variantId,column:draft.column,before:draft.before,value:draft.raw}});if(queue.length){const warning=saveDraft(owner,{version:1,id:recoveryId,at:new Date().toISOString(),kind:'stock',queue});if(warning)setMessage(warning)}else removeDraft(owner,recoveryId)}catch{setMessage('No se pudo actualizar la copia de recuperación. No cierres la página con cambios pendientes.')}},[owner,editor,recoveryId])
 useEffect(()=>editor.subscribe(persist),[editor,persist])
 const setDraft=useCallback((value:Draft|null)=>{draftRef.current=value;setDraftState(value);persist()},[persist])
 const dirty=!!draft&&draft.raw!==draft.original||snapshot.pending>0||moving||snapshot.historyBusy||protectBusy
 useEffect(()=>onDirtyChange?.(dirty),[dirty,onDirtyChange])
 useEffect(()=>onHistoryChange?.({undo:()=>void editor.undo(),redo:()=>void editor.redo(),canUndo:snapshot.canUndo,canRedo:snapshot.canRedo,restore:queue=>editor.restore(queue)}),[editor,snapshot.canUndo,snapshot.canRedo,onHistoryChange])
 useEffect(()=>{const refresh=()=>void editor.refresh().catch(e=>setMessage(String(e)));const timer=setInterval(refresh,5000);window.addEventListener('otto-stock-changed',refresh);return()=>{clearInterval(timer);window.removeEventListener('otto-stock-changed',refresh)}},[editor])
 useEffect(()=>{if(!dirty)return;const unload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',unload);return()=>window.removeEventListener('beforeunload',unload)},[dirty])
 useEffect(()=>{if(!active)return;const key=(e:KeyboardEvent)=>{if(document.querySelector('dialog[open]')||!(e.ctrlKey||e.metaKey)||!['z','y'].includes(e.key.toLowerCase())||e.altKey)return;const d=draftRef.current;if(e.target instanceof HTMLInputElement&&(!d||d.raw!==d.original))return;e.preventDefault();setDraft(null);if(e.key.toLowerCase()==='y'||e.shiftKey)void editor.redo();else void editor.undo()};document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key)},[editor,active,setDraft])
 const finish=useCallback((keep=false)=>{const d=draftRef.current;if(!d)return true;if(d.raw!==d.original){try{editor.commit({variantId:d.variantId,column:d.column,before:d.before,value:d.raw});const before=stockValue(editor.getSnapshot().data,d.variantId,d.column);setDraft(keep?{...d,original:d.raw,before}:null);setMessage('')}catch(e){setMessage(e instanceof Error?e.message:'Revisá la celda');return false}}else if(!keep)setDraft(null);return true},[editor,setDraft])
 useEffect(()=>{if(!draft||draft.raw===draft.original)return;const timer=setTimeout(()=>finish(true),1000);return()=>clearTimeout(timer)},[draft,finish])
 function mark(id:string,column:number,row:number,extend=false){if(!finish())return;setFocusId(id);const address=`${String.fromCharCode(65+column)}${row}`;setRange(extend?`${range.split(':')[0]}:${address}`:address)}
 function begin(id:string,column:StockColumn,row:number,extend=false){if(moving||protectBusy||snapshot.historyBusy||!finish())return;mark(id,column,row,extend);if(protecting)return;if(!protection){setMessage('Esperá que cargue la protección de celdas.');return}if(locked.has(stockCellKey(id,column))){setMessage('Celda bloqueada para escritura manual. Podés desbloquearla desde Protección; los botones siguen funcionando.');return}const value=stockValue(editor.getSnapshot().data,id,column);setDraft({variantId:id,column,raw:String(value??''),original:String(value??''),before:value,address:`${String.fromCharCode(65+column)}${row}`})}
 const products=new Map(state.products.map(p=>[p.id,p]))
 const allRows=state.variants.filter(v=>products.has(v.productId)&&!products.get(v.productId)!.archived).map((variant,index)=>({variant,rowNumber:index+10}))
 const brands=[...new Set(state.products.filter(p=>!p.archived&&p.brand).map(p=>p.brand))].sort((a,b)=>a.localeCompare(b,'es'))
 const rows=allRows.filter(({variant:v})=>(!brandFilter||products.get(v.productId)!.brand===brandFilter)&&`${v.label} ${v.sku} ${products.get(v.productId)!.name} ${products.get(v.productId)!.brand}`.toLowerCase().includes(query.toLowerCase()))
 let selectedCells=new Set<string>();try{selectedCells=new Set(selectedAddresses(range,allRows.length+9,12))}catch{/* Validate ranges when applying. */}
 async function protect(checked:boolean){if(!protection||protectBusy||snapshot.pending||!finish())return;setProtectBusy(true);try{const addresses=selectedAddresses(range,allRows.length+9,12);if(addresses.some(a=>coordinates(a).row<10))throw Error('Seleccioná celdas de productos, desde la fila 10.');const next=new Set(protection.cells);for(const a of addresses){const {row,col}=coordinates(a),v=allRows.find(r=>r.rowNumber===row)?.variant;if(v){const key=stockCellKey(v.id,col-1);if(checked)next.add(key);else next.delete(key)}}const r=await fetch(api+'/proteccion',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:protection.revision,cells:[...next],operationId:crypto.randomUUID()})}),d=await r.json();if(!r.ok)throw Error(d.error);setProtection(d);setMessage(checked?'Selección bloqueada. Los movimientos de la app siguen actualizándola.':'Selección desbloqueada para escritura manual. Las columnas calculadas siguen siendo resultados de la app.')}catch(e){setMessage(String(e))}finally{setProtectBusy(false)}}
 const focused=rows.find(r=>r.variant.id===focusId)?.variant??rows[0]?.variant,product=focused?products.get(focused.productId):undefined
 async function movementCommand(command:SheetCommand|{type:'brand';productId:string;brand:string},operationId=crypto.randomUUID()){
  if(snapshot.pending||!finish())throw Error('Esperá que terminen de guardarse las celdas.')
  setMoving(true);setMessage('')
  try{
   const current=command.type==='order'?state:await read()
   const payload=command.type==='brand'?productBrandCommand(current,command.productId,command.brand):command
   const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({command:payload,revision:current.revision,operationId})}),d=await r.json()
   if(!r.ok)throw Error(d.error)
   await editor.refresh()
   if(command.type==='create_product'||command.type==='create_presentation'){
    const previous=new Set(current.variants.map(v=>v.id))
    const added=(d as SheetState).variants.find(v=>!previous.has(v.id)&&v.sku===command.variant.sku)
    if(added){setFocusId(added.id);setQuery('');setBrandFilter('')}
   }else if('variantId'in command&&command.variantId)setFocusId(command.variantId)
   if(command.type==='brand')setBrandFilter('')
   setMessage(command.type==='brand'?'Marca guardada en el producto y todas sus presentaciones.':command.type==='order'?'Venta local registrada en Pedidos. Stock descontado; cobro pendiente.':command.type==='create_product'||command.type==='create_presentation'?'Alta guardada. Presentación y stock actualizados.':'Movimiento guardado. Stock actualizado.')
  }catch(e){setMessage(String(e));throw e}finally{setMoving(false)}
 }
 const totals:Record<number,string|number>={1:rows.reduce((n,r)=>n+r.variant.stock,0),3:referenceMoney(rows.reduce((n,r)=>n+r.variant.stock*r.variant.cost,0)),9:rows.reduce((n,r)=>n+r.variant.sold,0),10:rows.reduce((n,r)=>n+r.variant.opened,0)}
 const movementDisabled=moving||!!snapshot.pending||protectBusy
 return <section className={styles.workspace} aria-label="Planilla de productos">
 <div className={`${toolbar.bar} ${toolbar.stockBar}`} aria-label="Herramientas de stock">
  <label className={toolbar.search}><Search size={16} aria-hidden="true"/><input aria-label="Buscar en la planilla" placeholder="Buscar producto o código…" value={query} onChange={e=>{if(finish())setQuery(e.target.value)}}/>{query?<button type="button" aria-label="Limpiar búsqueda" onClick={()=>{if(finish())setQuery('')}}><X size={15}/></button>:null}</label>
  <label className={toolbar.filter}><span>Marca</span><select aria-label="Filtrar por marca" value={brandFilter} onChange={e=>{if(finish())setBrandFilter(e.target.value)}}><option value="">Todas las marcas</option>{brands.map(brand=><option key={brand} value={brand}>{brand}</option>)}</select></label>
  <WorksheetMenu label="Productos">
   {product?<p>Seleccionado: <strong>{product.name}</strong> · {product.brand||'Sin marca'}</p>:null}
   <button type="button" disabled={dirty} onClick={()=>{if(finish())setCatalog('product')}}>Nuevo producto</button>
   <button type="button" disabled={dirty||!state.products.some(p=>!p.archived)} onClick={()=>{if(finish())setCatalog('presentation')}}>Agregar presentación</button>
   <button type="button" disabled={dirty||!product} onClick={()=>{if(product&&finish())setBrandProductId(product.id)}}>Cambiar / agregar marca</button>
   <Link href="/admin/productos?vista=fichas">Fotos y publicación</Link>
  </WorksheetMenu>
  <WorksheetMenu label="Stock">
   {focused?<p>{focused.stock} bolsas cerradas · {product?.looseKg??0} kg sueltos</p>:null}
   <button type="button" disabled={movementDisabled} onClick={()=>{if(finish())setMovement('incoming')}}>Ingresó mercadería</button>
   <button type="button" disabled={movementDisabled} onClick={()=>{if(finish())setMovement('open')}}>Abrir bolsa</button>
   <button type="button" disabled={movementDisabled} onClick={()=>{if(finish())setMovement('adjust_loose')}}>Corregir kilos</button>
   <hr/>
   <button type="button" data-stock-protection-surface aria-pressed={protecting} onClick={()=>{if(finish())setProtecting(v=>!v)}}>Protección de celdas</button>
  </WorksheetMenu>
  <button type="button" className={`${toolbar.control} ${toolbar.primary}`} disabled={movementDisabled} onClick={()=>{if(finish())setMovement('sale')}}>Venta local</button>
 </div>
 {draft?<div className={styles.editBar}><span className={styles.address}>{draft.address}</span><span>Editar {stockLabels[draft.column]}</span></div>:null}
 {protecting?<div data-stock-protection-surface className={styles.protection}><label>Celda o rango<input aria-label="Rango de stock a proteger" value={range} onChange={e=>setRange(e.target.value.toUpperCase())}/></label><button disabled={!protection||protectBusy||!!snapshot.pending} onClick={()=>void protect(true)}>Bloquear selección</button><button disabled={!protection||protectBusy||!!snapshot.pending} onClick={()=>void protect(false)}>Desbloquear selección</button><span>Marcá celdas con clic o Mayús + clic. El bloqueo impide escribir, no los pedidos ni los botones.</span></div>:null}
 <p role={snapshot.error?'alert':'status'} className={styles.status}>{snapshot.error||message}{snapshot.error?<><button onClick={()=>void editor.retry()}>Reintentar guardado</button><button onClick={()=>{if(window.confirm('¿Descartar solo las ediciones pendientes que no se pudieron guardar?'))void editor.discard()}}>Descartar pendientes</button></>:null}</p>
 <div data-stock-protection-surface className={styles.viewport}><table className={styles.sheet}><caption className="sr-only">STOCK Y PRECIO. Columnas A a L del Excel original.</caption><colgroup><col style={{width:32}}/>{referenceWidths.map((width,index)=><col key={index} style={{width}}/>)}</colgroup><thead>
 <tr className={styles.letters}><th aria-label="Número de fila"/>{referenceHeadings.map((_,i)=><th key={i}>{String.fromCharCode(65+i)}</th>)}</tr>{[1,2,3,4,5,6,7].map(row=><tr key={row} className={styles.introRow}><th className={styles.rowNumber}>{row}</th>{row===2?<td colSpan={5} rowSpan={4} className={styles.title}>STOCK OTTO</td>:null}{Array.from({length:row>=2&&row<=5?7:12},(_,i)=><td key={i}/>)}</tr>)}<tr className={styles.totals}><th className={styles.rowNumber}>8</th>{referenceHeadings.map((_,i)=><td key={i} data-total={Object.hasOwn(totals,i)}>{totals[i]??''}</td>)}</tr><tr className={styles.headings}><th className={styles.rowNumber}>9</th>{referenceHeadings.map((heading,i)=><th key={i} scope="col" data-column={i}>{heading}</th>)}</tr></thead>
 <tbody>{rows.map(({variant:v,rowNumber})=><tr key={v.id}><th className={styles.rowNumber}>{rowNumber}</th>{referenceRow(products.get(v.productId)!,v).map((value,column)=>{const editable=editableColumns.includes(column as StockColumn),editing=draft?.variantId===v.id&&draft.column===column,isLocked=locked.has(stockCellKey(v.id,column)),address=`${String.fromCharCode(65+column)}${rowNumber}`;return <td key={column} data-column={column} data-locked={isLocked} className={editing||protecting&&selectedCells.has(address)?styles.selected:undefined}>{editing?<input autoFocus aria-label={`Editar ${stockLabels[draft.column]} de ${v.label}`} value={draft.raw} onChange={e=>setDraft({...draft,raw:e.target.value})} onBlur={()=>finish()} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();setDraft(null)}if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();const d=draftRef.current;if(!d||!finish())return;const index=editableColumns.indexOf(d.column),next=e.key==='Enter'?rows[rows.findIndex(r=>r.variant.id===v.id)+1]:{variant:v,rowNumber};if(next)begin(next.variant.id,e.key==='Enter'?d.column:editableColumns[(index+(e.shiftKey?-1:1)+editableColumns.length)%editableColumns.length],next.rowNumber)}}}/>:editable||protecting?<button className={styles.cell} disabled={snapshot.historyBusy||moving||protectBusy} title={isLocked?'Bloqueada para escritura manual':!editable?'Dato calculado a partir de movimientos':undefined} aria-label={`${isLocked?'Bloqueada ':''}${editable?'Editar '+stockLabels[column as StockColumn]:'Seleccionar '+referenceHeadings[column]} de ${v.label}`} onClick={e=>{if(editable)begin(v.id,column as StockColumn,rowNumber,e.shiftKey);else mark(v.id,column,rowNumber,e.shiftKey)}} onKeyDown={e=>{if(e.key==='F2'&&editable){e.preventDefault();begin(v.id,column as StockColumn,rowNumber)}}}>{value}{isLocked?' 🔒':''}</button>:value}</td>})}</tr>)}</tbody>
 </table></div>{brandProductId&&products.get(brandProductId)?<ProductBrandDialog key={brandProductId} product={products.get(brandProductId)!} brands={brands} busy={moving} onSave={(brand,operationId)=>movementCommand({type:'brand',productId:brandProductId,brand},operationId)} onClose={()=>setBrandProductId(null)}/>:null}{catalog?<CatalogItemDialog state={state} mode={catalog} initialProductId={product?.id} busy={moving} onApply={movementCommand} onClose={()=>setCatalog(null)}/>:null}{movement?<StockMovementDialog key={movement} state={state} kind={movement} initialId={focused?.id} busy={moving} onApply={movementCommand} onClose={()=>setMovement(null)}/>:null}</section>
}
