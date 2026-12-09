import {worksheetAccess,worksheetErrorStatus} from '@/lib/planilla/access'
import {z} from 'zod'
import {documentSchema,type MonthlySheet} from '@/lib/planilla/monthly'
import {readMonthlyWorkbook,exportMonthlyWorkbook} from '@/lib/planilla/monthly-xlsx'
import {sheetSaveError} from '@/lib/planilla/sheet-names'
import {calculator} from '@/lib/planilla/formulas'
import {assertProtectedValues} from '@/lib/planilla/cell-protection'
export const runtime='nodejs'
export const dynamic='force-dynamic'
const access=worksheetAccess
function failure(error:unknown){const message=sheetSaveError(error);return Response.json({error:message},{status:worksheetErrorStatus(error)})}
export async function GET(request:Request){try{
  const client=await access(request),result=await client.from('admin_sheets').select('id,name,revision,document,updated_at').order('updated_at',{ascending:false});if(result.error)throw result.error
  if(new URL(request.url).searchParams.has('export'))return new Response(Buffer.from(await exportMonthlyWorkbook(result.data as MonthlySheet[])),{headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="OTTO-hojas-mensuales.xlsx"','Cache-Control':'no-store'}})
  return Response.json({sheets:result.data},{headers:{'Cache-Control':'no-store'}})
}catch(error){return failure(error)}}
export async function POST(request:Request){try{
  const client=await access(request)
  if(Number(request.headers.get('content-length'))>12*1024*1024)throw Error('La solicitud supera los 12 MB')
  if(request.headers.get('content-type')?.includes('multipart/form-data')){
    const file=(await request.formData()).get('file');if(!(file instanceof File)||!file.name.toLowerCase().endsWith('.xlsx')||file.size>10*1024*1024)throw Error('Elegí un .xlsx de hasta 10 MB')
    const sheets=await readMonthlyWorkbook(new Uint8Array(await file.arrayBuffer())),calc=calculator(sheets)
    const issues=sheets.flatMap(s=>Object.keys(s.document.cells).filter(a=>typeof s.document.cells[a].value==='string'&&String(s.document.cells[a].value).startsWith('=')).flatMap(a=>{const value=calc.value(s.name,a);return typeof value==='string'&&value.startsWith('#')?[`${s.name}!${a}: ${value}`]:[]}))
    return Response.json({sheets,warning:`Solo vista previa. Agregar una hoja no cambia precios, stock ni pedidos. No se importan macros, gráficos u objetos de Excel.${issues.length?` Hay ${issues.length} fórmulas con errores o no compatibles: ${issues.slice(0,8).join('; ')}. Se conserva la fórmula para revisarla, no se reemplaza por cero.`:' Las fórmulas del archivo se revisaron sin errores detectados.'}`})
  }
  const data=z.object({id:z.uuid(),name:z.string().trim().min(1).max(31).refine(n=>!/[\[\]:*?/\\]/.test(n)&&n.toUpperCase()!=='STOCK Y PRECIO','Nombre reservado o inválido'),revision:z.number().int().min(0),operationId:z.uuid(),document:documentSchema}).parse(await request.json())
  const previous=await client.from('admin_sheets').select('document,revision').eq('id',data.id).maybeSingle();if(previous.error)throw previous.error
  if(previous.data&&previous.data.revision===data.revision)assertProtectedValues(documentSchema.parse(previous.data.document),data.document)
  const result=await client.rpc('save_admin_sheet',{p_id:data.id,p_name:data.name,p_document:data.document,p_revision:data.revision,p_operation_id:data.operationId});if(result.error)throw result.error
  return Response.json(result.data)
}catch(error){return failure(error)}}
