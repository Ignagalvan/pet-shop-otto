'use client'
import {useCallback,useEffect,useMemo,useRef,useState,type CSSProperties} from 'react'
import {calculator,displayCell} from '@/lib/planilla/formulas'
import {cellAddress,columnName,coordinates,parseCellInput,pasteCells,type MonthlySheet,type SheetDocument,type SheetCell} from '@/lib/planilla/monthly'
import {editCellValue,protectCells,selectedAddresses} from '@/lib/planilla/cell-protection'
import styles from './monthly.module.css'

export function MonthlyGrid({sheet,sheets,change,busy,pending,onDraft}:{sheet:MonthlySheet;sheets:MonthlySheet[];change:(doc:SheetDocument)=>void;save:(doc:SheetDocument)=>void;busy:boolean;pending:(value:boolean)=>void;onDraft?:(doc:SheetDocument|null)=>void}){
 const [selected,setSelected]=useState('A1'),[raw,setRawState]=useState(String(sheet.document.cells.A1?.value??'')),[editing,setEditingState]=useState(false),[notice,setNotice]=useState('')
 const [range,setRange]=useState('A1')
 const rawRef=useRef(raw),editingRef=useRef(false)
 const setRaw=useCallback((value:string)=>{rawRef.current=value;setRawState(value)},[])
 const setEditing=useCallback((value:boolean)=>{editingRef.current=value;setEditingState(value)},[])
 const doc=sheet.document
 useEffect(()=>{onDraft?.(editing&&raw!==String(doc.cells[selected]?.value??'')?{...doc,cells:{...doc.cells,[selected]:{...doc.cells[selected],value:parseCellInput(raw)}}}:null)},[raw,editing,doc,selected,onDraft])
 const calc=useMemo(()=>calculator(sheets.map(s=>s.id===sheet.id?sheet:s)),[sheets,sheet])
 const mergeMap=useMemo(()=>{const anchors=new Map<string,{rows:number;cols:number}>(),hidden=new Set<string>();for(const range of doc.merges){const [a,b]=range.split(':').map(coordinates);anchors.set(cellAddress(a.row,a.col),{rows:b.row-a.row+1,cols:b.col-a.col+1});for(let r=a.row;r<=b.row;r++)for(let c=a.col;c<=b.col;c++)if(r!==a.row||c!==a.col)hidden.add(cellAddress(r,c))}return {anchors,hidden}},[doc.merges])
 const cellValue=(address:string)=>String(doc.cells[address]?.value??'')
 const apply=useCallback((keep=false)=>{if(busy||!editingRef.current)return;try{if(rawRef.current!==String(doc.cells[selected]?.value??''))change(editCellValue(doc,selected,parseCellInput(rawRef.current)));if(!keep)setEditing(false);pending(false)}catch(error){setNotice(String(error))}},[busy,change,doc,selected,setEditing,pending])
 useEffect(()=>{if(!editing||raw===String(doc.cells[selected]?.value??''))return;const timer=setTimeout(()=>apply(true),1000);return()=>clearTimeout(timer)},[raw,editing,doc,selected,apply])
 function choose(address:string,extend=false){apply();setRange(extend?`${selected}:${address}`:address);if(!extend){setSelected(address);setRaw(cellValue(address))}setEditing(false);pending(false)}
 function startEditing(address:string){choose(address);if(doc.cells[address]?.locked){setNotice(`La celda ${address} está bloqueada. Usá Desbloquear selección para editarla.`);return}setEditing(true)}
 function protect(locked:boolean){try{if(editingRef.current&&rawRef.current!==cellValue(selected)){setNotice('Confirmá la edición antes de cambiar la protección.');return}change(protectCells(doc,range,locked));setNotice(locked?'Selección bloqueada para escritura manual. Las fórmulas siguen calculando.':'Selección desbloqueada.');setEditing(false);pending(false)}catch(e){setNotice(String(e))}}
 let selection=new Set<string>();try{selection=new Set(selectedAddresses(range,doc.rows,doc.cols))}catch{/* A range is validated before applying it. */}
 function move(dr:number,dc:number){const p=coordinates(selected),r=Math.max(1,Math.min(doc.rows,p.row+dr)),c=Math.max(1,Math.min(doc.cols,p.col+dc));choose(cellAddress(r,c))}
 function format(style:Partial<NonNullable<SheetCell['style']>>){change({...doc,cells:{...doc.cells,[selected]:{...doc.cells[selected],value:doc.cells[selected]?.value??'',style:{...doc.cells[selected]?.style,...style}}}})}
 const errors=Object.keys(doc.cells).filter(a=>{const v=calc.value(sheet.name,a);return typeof v==='string'&&v.startsWith('#')})
 return <>
 <div className={styles.formulaBar}><strong>{selected}{doc.cells[selected]?.locked?' 🔒':''}</strong><span>fx</span><input aria-label="Contenido o fórmula de la celda" readOnly={!!doc.cells[selected]?.locked} value={editing?raw:cellValue(selected)} disabled={busy} onBlur={()=>apply()} onChange={e=>{if(doc.cells[selected]?.locked)return;setRaw(e.target.value);setEditing(true);pending(true)}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();apply()}if(e.key==='Escape'){e.preventDefault();setRaw(cellValue(selected));setEditing(false);pending(false)}}}/><span>Guardado automático · Ctrl+Z / Ctrl+Y</span></div>
 <div className={styles.protectionTools} aria-label="Protección de celdas"><label>Celda o rango<input aria-label="Celda o rango a proteger" value={range} onChange={e=>setRange(e.target.value.toUpperCase())} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();try{const first=selectedAddresses(range,doc.rows,doc.cols)[0];setSelected(first);setRaw(cellValue(first));setNotice('Rango seleccionado.')}catch(error){setNotice(String(error))}}}}/></label><button disabled={busy} onClick={()=>protect(true)}>Bloquear selección</button><button disabled={busy} onClick={()=>protect(false)}>Desbloquear selección</button><span>También podés usar Mayús + clic para marcar un rango. Bloquear no detiene los cálculos.</span></div>
 <div className={styles.tools}>
 <button disabled={busy} onClick={()=>format({bold:!doc.cells[selected]?.style?.bold})}>Negrita</button>
 <label>Texto <input aria-label="Color de texto" type="color" value={doc.cells[selected]?.style?.color??'#000000'} disabled={busy} onChange={e=>format({color:e.target.value})}/></label>
 <label>Fondo <input aria-label="Color de fondo" type="color" value={doc.cells[selected]?.style?.fill??'#ffffff'} disabled={busy} onChange={e=>format({fill:e.target.value})}/></label>
 <select aria-label="Formato de celda" disabled={busy} value={doc.cells[selected]?.style?.format??''} onChange={e=>format({format:e.target.value})}><option value="">General</option><option value="$#,##0.00">Pesos</option><option value="0.00%">Porcentaje</option><option value="dd/mm/yyyy">Fecha</option></select>
 <button disabled={busy||doc.rows>=1000} onClick={()=>change({...doc,rows:Math.min(1000,doc.rows+25)})}>+25 filas</button><button disabled={busy||doc.cols>=40} onClick={()=>change({...doc,cols:doc.cols+1,widths:[...doc.widths,110]})}>+ Columna</button>
 <span>Texto, números o fórmulas con = · Doble clic/F2 edita · Enter acepta · Pegado desde Excel</span>
 </div>
 {errors.length?<p role="alert" className={styles.warning}>{errors.length} celdas con errores de fórmula: {errors.slice(0,8).join(', ')}. Revisalas; no son importes válidos.</p>:null}
 <p role="status">{notice}</p>
 <div className={styles.viewport} onPaste={event=>{const text=event.clipboardData.getData('text/plain');if(event.target instanceof HTMLInputElement&&!/[\t\n]/.test(text))return;event.preventDefault();try{change(pasteCells(doc,selected,text));setRaw(text.split(/[\t\n]/)[0]);setEditing(false);pending(false)}catch(error){setNotice(String(error))}}}>
 <table className={styles.grid}><colgroup><col style={{width:32}}/>{Array.from({length:doc.cols},(_,i)=><col key={i} style={{width:doc.widths[i]??110}}/>)}</colgroup><thead><tr><th/>{Array.from({length:doc.cols},(_,c)=><th key={c}>{columnName(c+1)}</th>)}</tr></thead><tbody>
 {Array.from({length:doc.rows},(_,ri)=><tr key={ri}><th>{ri+1}</th>{Array.from({length:doc.cols},(_,ci)=>{
  const address=cellAddress(ri+1,ci+1);if(mergeMap.hidden.has(address))return null
  const cell=doc.cells[address],merge=mergeMap.anchors.get(address),value=calc.value(sheet.name,address),style=cell?.style
  const css:CSSProperties={backgroundColor:style?.fill,color:typeof value==='string'&&value.startsWith('#')?'#b91c1c':style?.color,fontWeight:style?.bold?'bold':undefined,fontStyle:style?.italic?'italic':undefined,fontSize:style?.size?`${style.size}pt`:undefined,textAlign:style?.align??(typeof value==='number'?'right':'left'),whiteSpace:style?.wrap?'normal':undefined}
  return <td key={ci} rowSpan={merge?.rows} colSpan={merge?.cols} style={css} data-selected={selection.has(address)} data-locked={!!cell?.locked}>
  {selected===address&&editing&&!cell?.locked?<input autoFocus aria-label={`Editar ${address}`} disabled={busy} value={raw} onBlur={()=>apply()} onChange={e=>{setRaw(e.target.value);pending(true)}} onKeyDown={e=>{if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();apply();const p=coordinates(selected);const a=cellAddress(Math.min(doc.rows,p.row+(e.key==='Enter'?1:0)),Math.min(doc.cols,p.col+(e.key==='Tab'?1:0)));setSelected(a);setRange(a);setRaw(cellValue(a))}if(e.key==='Escape'){e.preventDefault();setEditing(false);pending(false);setRaw(cellValue(selected))}}}/>:<button disabled={busy} title={cell?.locked?'Bloqueada para escritura manual. Podés desbloquearla desde Protección.':typeof cell?.value==='string'&&cell.value.startsWith('=')?cell.value:undefined} aria-label={`${address}${cell?.locked?' bloqueada':''}: ${displayCell(value,style?.format)}`} onClick={e=>choose(address,e.shiftKey)} onDoubleClick={()=>startEditing(address)} onKeyDown={e=>{if(e.key==='Enter'||e.key==='F2'){e.preventDefault();startEditing(address)}else if(e.key.startsWith('Arrow')){e.preventDefault();move(e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0,e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0)}else if((e.key==='Delete'||e.key==='Backspace'||e.key.length===1)&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();if(cell?.locked){setNotice(`La celda ${address} está bloqueada.`);return}choose(address);setRaw(e.key==='Delete'||e.key==='Backspace'?'':e.key);setEditing(true);pending(true)}}}>{displayCell(value,style?.format)||'\u00a0'}{cell?.locked?<span className={styles.cellLock} aria-hidden> 🔒</span>:null}</button>}
  </td>
 })}</tr>)}
 </tbody></table></div>
 </>
}
