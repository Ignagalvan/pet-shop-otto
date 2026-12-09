import { NextResponse } from 'next/server'
import { parseOttoWorkbook } from '@/lib/imports/otto-parser'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { worksheetEnabled } from '@/lib/planilla/feature'

const MAX_FILE_SIZE = 15 * 1024 * 1024

export async function POST(request: Request) {
  if (worksheetEnabled()) return NextResponse.json({ error: 'Usá la revisión de Excel desde Planilla para preservar el stock actual.' }, { status: 409 })
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: 'Supabase no está configurado.' }, { status: 503 })
  }

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'Sesión vencida.' }, { status: 401 })
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', user.id)
    .maybeSingle()

  if (!profile) {
    return NextResponse.json({ error: 'No tenés permiso para importar.' }, { status: 403 })
  }

  const form = await request.formData()
  const file = form.get('file')

  if (!(file instanceof File) || !file.name.toLowerCase().endsWith('.xlsx')) {
    return NextResponse.json({ error: 'Elegí un archivo Excel .xlsx.' }, { status: 400 })
  }
  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json({ error: 'El archivo supera el límite de 15 MB.' }, { status: 413 })
  }

  try {
    const parsed = await parseOttoWorkbook(await file.arrayBuffer())

    if (parsed.summary.errors > 0) {
      return NextResponse.json(
        { error: 'El archivo contiene errores que deben corregirse antes de importarlo.' },
        { status: 422 },
      )
    }

    const { data, error } = await supabase.rpc('apply_otto_import', {
      p_file_name: file.name,
      p_rows: parsed.rows,
    })

    if (error) throw error
    return NextResponse.json(data)
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'No pudimos aplicar la importación.',
      },
      { status: 422 },
    )
  }
}
