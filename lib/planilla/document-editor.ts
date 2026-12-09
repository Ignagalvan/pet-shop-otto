import {documentSchema,type MonthlySheet,type SheetDocument} from './monthly'
import {saveError} from './save-error'
type Content=Pick<MonthlySheet,'name'|'document'>
type Request=MonthlySheet&{operationId:string}
const content=(sheet:Content)=>JSON.stringify({name:sheet.name,document:sheet.document},(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))):value)
export type DocumentSnapshot={sheet:MonthlySheet;pending:boolean;error:string;canUndo:boolean;canRedo:boolean;historyRevision:number}
export class DocumentEditor{
 private confirmed:MonthlySheet;private desired:MonthlySheet;private past:Content[]=[];private future:Content[]=[];private error='';private running=false;private request:Request|null=null;private timer:ReturnType<typeof setTimeout>|null=null;private listeners=new Set<()=>void>();private snapshot:DocumentSnapshot;private historyRevision=0
 constructor(initial:MonthlySheet,private send:(request:Request)=>Promise<MonthlySheet>){this.confirmed=structuredClone(initial);this.desired=structuredClone(initial);this.snapshot={sheet:this.desired,pending:false,error:'',canUndo:false,canRedo:false,historyRevision:0}}
 subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener)}}
 getSnapshot=()=>this.snapshot
 private publish(){this.snapshot={sheet:this.desired,pending:this.running||!!this.request||content(this.desired)!==content(this.confirmed),error:this.error,canUndo:!!this.past.length,canRedo:!!this.future.length,historyRevision:this.historyRevision};this.listeners.forEach(fn=>fn())}
 private schedule(){if(this.timer)clearTimeout(this.timer);this.timer=setTimeout(()=>void this.flush(),350)}
 change(document:SheetDocument){documentSchema.parse(document);this.set({...this.desired,document})}
 rename(name:string){this.set({...this.desired,name})}
 private set(next:MonthlySheet){if(content(next)===content(this.desired))return;this.past.push({name:this.desired.name,document:this.desired.document});this.past=this.past.slice(-50);this.future=[];this.desired=next;this.publish();if(!this.error)this.schedule()}
 undo=()=>{const previous=this.past.pop();if(!previous)return;this.future.push({name:this.desired.name,document:this.desired.document});this.desired={...this.desired,...previous};this.historyRevision++;this.publish();if(!this.error)this.schedule()}
 redo=()=>{const next=this.future.pop();if(!next)return;this.past.push({name:this.desired.name,document:this.desired.document});this.desired={...this.desired,...next};this.historyRevision++;this.publish();if(!this.error)this.schedule()}
 async flush(){if(this.timer){clearTimeout(this.timer);this.timer=null}if(this.running||this.error)return;this.running=true;this.publish()
  try{while(this.request||content(this.desired)!==content(this.confirmed)){
   this.request??={...structuredClone(this.desired),revision:this.confirmed.revision,operationId:crypto.randomUUID()}
   const saved=await this.send(this.request);if(content(saved)!==content(this.request))throw Error('La hoja cambió desde otra ventana. Tu edición sigue en pantalla; no se sobrescribieron los cambios externos.');this.confirmed=saved;this.request=null;this.desired={...this.desired,revision:saved.revision,updated_at:saved.updated_at};this.publish()
  }}catch(error){this.error=saveError(error)}finally{this.running=false;this.publish()}}
 async retry(){if(this.running)return;this.error='';this.publish();await this.flush()}
 discard(sheet:MonthlySheet){if(this.running)throw Error('Esperá que termine el guardado');if(this.timer)clearTimeout(this.timer);this.timer=null;this.request=null;this.error='';this.past=[];this.future=[];this.confirmed=structuredClone(sheet);this.desired=structuredClone(sheet);this.historyRevision++;this.publish()}
 refresh(sheet:MonthlySheet){if(this.running||this.snapshot.pending||this.error)return;if(content(sheet)!==content(this.confirmed)){this.past=[];this.future=[];this.historyRevision++}this.confirmed=sheet;this.desired=sheet;this.publish()}
}
