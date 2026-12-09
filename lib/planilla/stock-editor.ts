import {priceInput,salePrice,type SheetCommand,type SheetState,type SheetVariant} from './model'
import {parseCellInput} from './monthly'
import {pendingSchema,type SavedPending} from './recovery'
import {saveError} from './save-error'

export const editableColumns=[0,1,2,4,5,6,7,8] as const
export type StockColumn=typeof editableColumns[number]
export const stockLabels:Record<StockColumn,string>={0:'nombre',1:'stock',2:'precio compra',4:'recargo bolsa en pesos',5:'precio bolsa',6:'recargo kilo en pesos',7:'kilos por bolsa',8:'precio kilo'}
const round=(n:number)=>Math.round(n*100)/100
export function stockValue(state:SheetState,id:string,column:StockColumn):string|number|null{
 const v=state.variants.find(v=>v.id===id);if(!v)throw Error('Producto no encontrado')
 const p=state.products.find(p=>p.id===v.productId)
 switch(column){case 0:return v.label||p?.name||'';case 1:return v.stock;case 2:return v.cost;case 4:return round(v.cost*v.markup/100);case 5:return v.actualPackagePrice??salePrice(v);case 6:return round(v.cost*v.kgMarkup/100);case 7:return v.weightKg;case 8:return p?.looseBasis===id&&(p.actualLoosePrice??0)>0?p.actualLoosePrice!:v.actualKgPrice??salePrice(v,true)}
}
export type CellEdit={variantId:string;column:StockColumn;before:string|number|null;value:string|number|null}
export function cellCommands(state:SheetState,edit:CellEdit):SheetCommand[]{
 const v=state.variants.find(v=>v.id===edit.variantId);if(!v)throw Error('Producto no encontrado')
 const value=typeof edit.value==='string'?parseCellInput(edit.value):edit.value
 if(edit.column===0){const label=String(edit.value??'').trim();if(!label||label.length>300)throw Error('Escribí un nombre de hasta 300 caracteres');return [{type:'variant_label',variantId:v.id,label}]}
 if(edit.column===7&&(value===''||value===null))return variantEdit(v,{weightKg:null})
 if(typeof value!=='number'||!Number.isFinite(value)||value<0)throw Error('Ingresá un número válido, de cero en adelante')
 if(edit.column===1){if(!Number.isSafeInteger(value)||value>1000000)throw Error('El stock debe ser una cantidad de bolsas enteras');return [{type:'movement',variantId:v.id,kind:'adjust_bag',quantity:value,reason:'Edición automática en planilla'}]}
 if(edit.column===5||edit.column===8){if(value>100000000)throw Error('El precio supera el máximo permitido');return [{type:'variant_sale',variantId:v.id,mode:edit.column===5?'bag':'loose',price:value}]}
 if((edit.column===4||edit.column===6)&&v.cost===0&&value!==0)throw Error('Ingresá el costo antes del recargo en pesos')
 const percent=v.cost?Number((round(value)*100/v.cost).toFixed(10)):0
 const patch=edit.column===2?{cost:round(value)}:edit.column===4?{markup:percent}:edit.column===6?{kgMarkup:percent}:{weightKg:value}
 return variantEdit(v,patch)
}
function variantEdit(v:SheetVariant,patch:Partial<SheetVariant>):SheetCommand[]{
 const data={cost:v.cost,markup:v.markup,kgMarkup:v.kgMarkup,rounding:v.rounding,weightKg:v.weightKg,sku:v.sku,label:v.label,...patch}
 priceInput.parse(data);if(salePrice(data)===null)throw Error('Revisá costo, recargo o peso')
 return [{type:'variant',id:v.id,productId:v.productId,data}]
}
function inverse(state:SheetState,edit:CellEdit):SheetCommand[]{
 const v=state.variants.find(v=>v.id===edit.variantId)!
 if([2,4,6,7].includes(edit.column)){
  const commands=variantEdit(v,{})
  commands.push({type:'variant_sale',variantId:v.id,mode:'bag',price:Number(stockValue(state,v.id,5)??0)})
  commands.push({type:'variant_sale',variantId:v.id,mode:'loose',price:Number(stockValue(state,v.id,8)??0)})
  return commands
 }
 return cellCommands(state,{...edit,value:stockValue(state,v.id,edit.column)})
}
function fingerprint(state:SheetState,edit:CellEdit){
 const v=state.variants.find(v=>v.id===edit.variantId)!
 if([2,4,6,7].includes(edit.column))return JSON.stringify([v.cost,v.markup,v.kgMarkup,v.rounding,v.weightKg,stockValue(state,v.id,5),stockValue(state,v.id,8)])
 return JSON.stringify(stockValue(state,v.id,edit.column))
}
const equal=(a:unknown,b:unknown)=>typeof a==='number'&&typeof b==='number'?Math.abs(a-b)<0.00001:a===b
function preview(state:SheetState,commands:SheetCommand[]){
 const next=structuredClone(state)
 for(const command of commands){
  const id=command.type==='variant'?command.id:'variantId'in command?command.variantId:undefined
  const v=next.variants.find(v=>v.id===id);if(!v)throw Error('Producto no encontrado')
  const p=next.products.find(p=>p.id===v.productId)!
  if(command.type==='variant_label')v.label=command.label
  if(command.type==='variant'){
   Object.assign(v,command.data);v.actualPackagePrice=salePrice(v)??0;v.actualKgPrice=salePrice(v,true)??undefined
   if(p.looseBasis===v.id&&(v.actualKgPrice??0)>0)p.actualLoosePrice=v.actualKgPrice
  }
  if(command.type==='variant_sale'){if(command.mode==='bag')v.actualPackagePrice=command.price;else{v.actualKgPrice=command.price;if(p.looseBasis===v.id)p.actualLoosePrice=command.price}}
  if(command.type==='movement'&&command.kind==='adjust_bag'){v.incoming+=command.quantity-v.stock;v.stock=command.quantity}
 }
 return next
}
type Batch={commands:SheetCommand[];revision:number;operationId:string}
type Transport={send:(batch:Batch)=>Promise<SheetState>;load:()=>Promise<SheetState>}
type Entry={edit:CellEdit;before:SheetState;after:SheetState;commands:SheetCommand[];inverse:SheetCommand[]}
type Pending={edit:CellEdit;batch?:Batch;recovered?:boolean}
export type StockEditorSnapshot={data:SheetState;pending:number;error:string;historyBusy:boolean;canUndo:boolean;canRedo:boolean}
export class StockEditor{
 private server:SheetState;private queue:Pending[]=[];private past:Entry[]=[];private future:Entry[]=[];private running=false;private historyBusy=false;private error='';private listeners=new Set<()=>void>();private snapshot:StockEditorSnapshot
 constructor(initial:SheetState,private transport:Transport){this.server=initial;this.snapshot={data:initial,pending:0,error:'',historyBusy:false,canUndo:false,canRedo:false}}
 getSnapshot=()=>this.snapshot
 subscribe=(fn:()=>void)=>{this.listeners.add(fn);return()=>{this.listeners.delete(fn)}}
 getRecovery=():SavedPending=>structuredClone(this.queue.map(({edit,batch})=>({edit,...(batch?{batch}:{})})))
 restore(queue:SavedPending){if(this.queue.length||this.running||this.historyBusy)throw Error('Guardá o resolvé primero las ediciones actuales');this.queue=pendingSchema.parse(queue).map(item=>({...item,recovered:true}));this.error='Se recuperaron ediciones pendientes. Reintentá para verificar los datos actuales antes de guardarlas.';this.publish()}
 private publish(){let data=this.server;try{for(const item of this.queue)data=preview(data,cellCommands(data,item.edit))}catch{ /* Keep the confirmed state if a dependent optimistic value is invalid. */ }
  this.snapshot={data,pending:this.queue.length,error:this.error,historyBusy:this.historyBusy,canUndo:!!this.past.length&&!this.historyBusy,canRedo:!!this.future.length&&!this.historyBusy};this.listeners.forEach(fn=>fn())}
 commit(edit:CellEdit){if(this.historyBusy)throw Error('Esperá que termine Deshacer');const data=this.snapshot.data;cellCommands(data,edit);if(equal(stockValue(data,edit.variantId,edit.column),edit.value))return;this.queue.push({edit});this.error='';this.publish();void this.drain()}
 private async drain(){if(this.running||this.historyBusy||this.error)return;this.running=true
  while(this.queue.length){const item=this.queue[0];try{
   if(!item.batch&&!equal(stockValue(this.server,item.edit.variantId,item.edit.column),item.edit.before))throw Error('Esa celda cambió desde otra ventana o una venta. Revisá los cambios antes de reintentar.')
   const before=this.server,commands=item.batch?.commands??cellCommands(before,item.edit)
   item.batch??={commands,revision:before.revision,operationId:crypto.randomUUID()}
   this.publish();const after=await this.transport.send(item.batch);this.server=after;this.queue.shift();if(!item.recovered)this.past.push({edit:item.edit,before,after:preview(before,commands),commands,inverse:inverse(before,item.edit)});this.past=this.past.slice(-50);this.future=[];this.publish()
  }catch(error){this.error=saveError(error);this.publish();break}}
  this.running=false
 }
 async refresh(){if(this.queue.length||this.historyBusy)return;const data=await this.transport.load();if(!this.queue.length&&!this.historyBusy&&data.revision>=this.server.revision){this.server=data;this.publish()}}
 async retry(){if(this.running||this.historyBusy)return;this.error='';this.publish();const first=this.queue[0];if(!first)return
  try{if(first.batch){try{const after=await this.transport.send(first.batch);const before=this.server;this.server=after;this.queue.shift();if(!first.recovered)this.past.push({edit:first.edit,before,after:preview(before,first.batch.commands),commands:first.batch.commands,inverse:inverse(before,first.edit)});this.future=[];this.publish();void this.drain();return}catch{/* Refresh only on explicit retry; never blindly overwrite another sale. */}}
   const fresh=await this.transport.load();if(!equal(stockValue(fresh,first.edit.variantId,first.edit.column),first.edit.before))throw Error('La celda cambió fuera de la planilla. No se sobrescribió. Podés descartar el cambio pendiente y revisar el valor actual.');this.server=fresh;first.batch=undefined;this.publish();void this.drain()
  }catch(error){this.error=saveError(error);this.publish()}}
 async discard(){if(this.running||this.historyBusy)return;const fresh=await this.transport.load();this.queue=[];this.server=fresh;this.error='';this.publish()}
 private async idle(){if(!this.queue.length)return;await new Promise<void>(resolve=>{const stop=this.subscribe(()=>{if(!this.queue.length||this.error){stop();resolve()}})})}
 undo=async()=>this.travel(false)
 redo=async()=>this.travel(true)
 private async travel(redo:boolean){await this.idle();if(this.error||this.historyBusy)return;const stack=redo?this.future:this.past,entry=stack.at(-1);if(!entry)return;this.historyBusy=true;this.publish()
  try{const fresh=await this.transport.load(),expected=redo?entry.before:entry.after;if(fingerprint(fresh,entry.edit)!==fingerprint(expected,entry.edit))throw Error('No se deshizo: esa celda cambió desde otra ventana o una venta. No se sobrescribió el stock actual.')
   const after=await this.transport.send({commands:redo?cellCommands(fresh,entry.edit):entry.inverse,revision:fresh.revision,operationId:crypto.randomUUID()});this.server=after;stack.pop();(redo?this.past:this.future).push(entry)
  }catch(error){this.error=saveError(error)}finally{this.historyBusy=false;this.publish()}}
}
