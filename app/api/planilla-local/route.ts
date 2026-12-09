import { z } from 'zod'
import { applyCommand, commandSchema } from '@/lib/planilla/model'
import { applyImport, exportWorkbook, importRowSchema, inspectWorkbook } from '@/lib/planilla/import'
import { assertLocalLab, readLocalSheet, transactLocalSheet } from '@/lib/planilla/local-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const envelope = z.object({ operationId: z.string().uuid(), revision: z.number().int().min(0) })
export async function GET(request: Request) {
  try {
    assertLocalLab(request)
    const state = await readLocalSheet()
    if (new URL(request.url).searchParams.get('export') === '1') return new Response(Buffer.from(await exportWorkbook(state)), { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="OTTO-planilla-local.xlsx"', 'Cache-Control': 'no-store' } })
    return Response.json(state, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) { return failure(error) }
}
export async function POST(request: Request) {
  try {
    assertLocalLab(request)
    if (Number(request.headers.get('content-length')) > 12 * 1024 * 1024) throw new Error('El archivo o solicitud supera los 12 MB')
    if (request.headers.get('content-type')?.includes('multipart/form-data')) {
      const data = await request.formData(), file = data.get('file')
      if (!(file instanceof File) || !file.name.toLowerCase().endsWith('.xlsx') || file.size > 10 * 1024 * 1024) throw new Error('Subí un archivo .xlsx de hasta 10 MB')
      return Response.json(await inspectWorkbook(new Uint8Array(await file.arrayBuffer()), await readLocalSheet()))
    }
    const raw = await request.json(), { operationId, revision } = envelope.parse(raw)
    if (raw.type === 'import') {
      const parsed = z.object({ digest: z.string().regex(/^[a-f0-9]{64}$/), rows: z.array(importRowSchema.extend({ sourceIssues: z.array(z.string().max(500)).max(30) })).min(1).max(5000) }).parse(raw)
      return Response.json(await transactLocalSheet(state => applyImport(state, parsed.rows, parsed.digest, operationId, revision)))
    }
    const command = commandSchema.parse(raw.command)
    return Response.json(await transactLocalSheet(state => applyCommand(state, command, operationId, revision)))
  } catch (error) { return failure(error) }
}
function failure(error: unknown) {
  const message = error instanceof z.ZodError ? error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('. ') : error instanceof Error ? error.message : 'No se pudo guardar'
  return Response.json({ error: message }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
}
