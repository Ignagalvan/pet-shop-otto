import {worksheetAccess,worksheetErrorStatus} from '@/lib/planilla/access'
import {z} from 'zod'
export const dynamic='force-dynamic'
const access=worksheetAccess
const fail=(e:unknown)=>Response.json({error:e instanceof Error?e.message:typeof e==='object'&&e&&'message'in e?String(e.message):'No se pudo guardar la protección'},{status:worksheetErrorStatus(e)})
export async function GET(request:Request){try{const client=await access(request),r=await client.from('worksheet_cell_protection').select('revision,cells').eq('id',true).single();if(r.error)throw r.error;return Response.json(r.data,{headers:{'Cache-Control':'no-store'}})}catch(e){return fail(e)}}
export async function POST(request:Request){try{const client=await access(request);if(Number(request.headers.get('content-length'))>1200000)throw Error('Selección demasiado grande');const d=z.object({revision:z.number().int().nonnegative(),cells:z.array(z.string().regex(/^[0-9a-f-]{36}:(?:[0-9]|10|11)$/)).max(24000),operationId:z.uuid()}).parse(await request.json());const r=await client.rpc('set_worksheet_cell_protection',{p_revision:d.revision,p_cells:d.cells,p_operation_id:d.operationId});if(r.error)throw r.error;return Response.json(r.data)}catch(e){return fail(e)}}
