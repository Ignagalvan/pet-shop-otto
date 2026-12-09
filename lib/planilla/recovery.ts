import {documentSchema,type MonthlySheet} from './monthly'
import {commandSchema} from './model'
import {z} from 'zod'

const edit=z.object({variantId:z.string(),column:z.union([z.literal(0),z.literal(1),z.literal(2),z.literal(4),z.literal(5),z.literal(6),z.literal(7),z.literal(8)]),before:z.union([z.string(),z.number(),z.null()]),value:z.union([z.string(),z.number(),z.null()])})
export const pendingSchema=z.array(z.object({edit,batch:z.object({commands:z.array(commandSchema),revision:z.number(),operationId:z.uuid()}).optional()})).max(1000)
export type SavedPending=z.infer<typeof pendingSchema>
export type RecoveryDraft={version:1;id:string;at:string;kind:'sheet';sheet:MonthlySheet}|{version:1;id:string;at:string;kind:'stock';queue:SavedPending}
const prefix='otto-draft-v1:'
export function saveDraft(owner:string,draft:RecoveryDraft){try{localStorage.setItem(`${prefix}${owner}:${draft.id}`,JSON.stringify(draft));return ''}catch{return 'No se pudo guardar la copia de recuperación en este navegador. No cierres la página hasta guardar o descargar tus cambios.'}}
export function removeDraft(owner:string,id:string){localStorage.removeItem(`${prefix}${owner}:${id}`)}
export function recoveryDrafts(owner:string):RecoveryDraft[]{
 const found:RecoveryDraft[]=[]
 for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!key?.startsWith(`${prefix}${owner}:`))continue
  try{const d=JSON.parse(localStorage.getItem(key)!);if(d.version!==1||typeof d.id!=='string')continue;if(d.kind==='sheet'){documentSchema.parse(d.sheet.document);if(typeof d.sheet.name==='string')found.push(d)}else if(d.kind==='stock'){pendingSchema.parse(d.queue);found.push(d)}}catch{/* Invalid browser entries are never applied to the inventory. */}
 }
 return found.sort((a,b)=>b.at.localeCompare(a.at))
}
