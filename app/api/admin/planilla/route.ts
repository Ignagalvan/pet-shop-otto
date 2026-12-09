import {revalidatePath} from 'next/cache'
import {worksheetAccess,worksheetErrorStatus} from '@/lib/planilla/access'
import { z } from 'zod'
import { commandSchema, type SheetState } from '@/lib/planilla/model'
import { exportWorkbook, inspectWorkbook, importRowSchema } from '@/lib/planilla/import'
import { rowProblems } from '@/lib/planilla/review'
import {exportFullWorkbook} from '@/lib/planilla/full-workbook'
import type {MonthlySheet} from '@/lib/planilla/monthly'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const access=worksheetAccess
function invalidateViews(){for(const path of ['/admin','/admin/productos','/admin/pedidos','/admin/historial','/','/productos'])revalidatePath(path);revalidatePath('/producto/[slug]','page')}
async function snapshot(supabase: Awaited<ReturnType<typeof access>>) {
  const { data, error } = await supabase.rpc('get_admin_worksheet')
  if (error) throw error
  return data as SheetState
}
export async function GET(request: Request) {
  try {
    const client=await access(request)
    if(new URL(request.url).searchParams.has('metadata')){
      const categories=await client.from('categories').select('name').order('sort_order');if(categories.error)throw categories.error
      return Response.json({categories:categories.data.map(c=>c.name)},{headers:{'Cache-Control':'no-store'}})
    }
    const state = await snapshot(client)
    if(new URL(request.url).searchParams.get('export')==='full'){
      const sheets=await client.from('admin_sheets').select('id,name,revision,document,updated_at').order('updated_at',{ascending:false});if(sheets.error)throw sheets.error
      const bytes=await exportFullWorkbook(state,sheets.data as MonthlySheet[])
      if((await snapshot(client)).revision!==state.revision)throw Error('El inventario cambió durante la descarga. Volvé a descargar para obtener una copia actualizada.')
      const latest=await client.from('admin_sheets').select('id,revision');if(latest.error)throw latest.error
      if(latest.data.length!==sheets.data.length||sheets.data.some(s=>!latest.data.some(n=>n.id===s.id&&n.revision===s.revision)))throw Error('Una hoja cambió durante la descarga. Volvé a descargar el libro actualizado.')
      return new Response(Buffer.from(bytes),{headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="OTTO-libro-completo.xlsx"','Cache-Control':'no-store'}})
    }
    if (new URL(request.url).searchParams.has('export')) return new Response(Buffer.from(await exportWorkbook(state)), { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="OTTO.xlsx"', 'Cache-Control': 'no-store' } })
    return Response.json(state, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) { return failure(error) }
}
export async function POST(request: Request) {
  try {
    const supabase = await access(request)
    if (Number(request.headers.get('content-length')) > 12 * 1024 * 1024) throw new Error('La solicitud supera los 12 MB')
    if (request.headers.get('content-type')?.includes('multipart/form-data')) {
      const file = (await request.formData()).get('file')
      if (!(file instanceof File) || !file.name.toLowerCase().endsWith('.xlsx') || file.size > 10 * 1024 * 1024) throw new Error('Elegí un .xlsx de hasta 10 MB')
      return Response.json(await inspectWorkbook(new Uint8Array(await file.arrayBuffer()), await snapshot(supabase)))
    }
    const raw = await request.json()
    const envelope = z.object({ revision: z.number().int().min(0), operationId: z.uuid() }).parse(raw)
    if(raw.type==='cell_batch'){
      const commands=z.array(commandSchema).min(1).max(4).parse(raw.commands)
      const {data,error}=await supabase.rpc('apply_admin_worksheet_batch',{p_operation_id:envelope.operationId,p_revision:envelope.revision,p_commands:commands})
      if(error)throw error
      invalidateViews()
      return Response.json(data)
    }
    let command: unknown
    if (raw.type === 'import') {
      const payload = z.object({ digest: z.string().regex(/^[a-f0-9]{64}$/), rows: z.array(importRowSchema.extend({ sourceIssues: z.array(z.string()) })).min(1).max(5000) }).parse(raw)
      const state = await snapshot(supabase)
      if (state.revision !== envelope.revision) throw new Error('Los datos cambiaron. Revisá nuevamente el archivo.')
      const errors = payload.rows.flatMap(r => rowProblems(r, state, payload.rows).map(e => `Fila ${r.row}: ${e}`))
      if (errors.length) throw new Error(errors.slice(0, 5).join('. '))
      // Base rows must be inserted before their explicitly grouped presentations.
      command = { type: 'import', digest: payload.digest, rows: [...payload.rows].sort((a, b) => Number(Boolean(a.targetProductId)) - Number(Boolean(b.targetProductId))) }
    } else command = commandSchema.parse(raw.command)
    const { data, error } = await supabase.rpc('apply_admin_worksheet', { p_operation_id: envelope.operationId, p_revision: envelope.revision, p_command: command })
    if (error) throw error
    invalidateViews()
    return Response.json(data)
  } catch (error) { return failure(error) }
}
function failure(error: unknown) {
  const message = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String(error.message) : 'No se pudo guardar'
  return Response.json({ error: message }, { status: worksheetErrorStatus(error) })
}
