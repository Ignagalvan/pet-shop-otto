import type { NextRequest } from 'next/server'
import { updateSupabaseSession } from '@/lib/supabase/proxy'
import { NextResponse } from 'next/server'
import { integratedReviewEnabled } from '@/lib/planilla/integrated-guard'

export async function proxy(request: NextRequest) {
  if (process.env.NODE_ENV === 'production' && ['/revision-local','/prueba-whatsapp','/api/planilla-local'].some(path=>request.nextUrl.pathname===path||request.nextUrl.pathname.startsWith(path+'/'))) return new NextResponse('No encontrado', {status:404})
  if (process.env.OTTO_INTEGRATED_REVIEW === '1' && (!integratedReviewEnabled() || !['localhost','127.0.0.1','[::1]'].includes(request.nextUrl.hostname))) return new NextResponse('Revisión bloqueada: se requiere Supabase local y acceso desde esta computadora.', { status: 403 })
  if (process.env.NODE_ENV === 'development' && process.env.OTTO_LOCAL_PLANILLA === '1') {
    const hostname = request.nextUrl.hostname
    if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return new NextResponse('Revisión solo en esta computadora', { status: 403 })
    if (request.nextUrl.pathname === '/') return NextResponse.redirect(new URL('/revision-local', request.url))
    if (request.nextUrl.pathname.startsWith('/revision-local') || request.nextUrl.pathname.startsWith('/api/planilla-local')) return NextResponse.next()
    return new NextResponse('Entorno aislado. Abrí /revision-local. Las rutas del sitio real están bloqueadas.', { status: 403 })
  }
  if (request.nextUrl.pathname === '/admin' || request.nextUrl.pathname.startsWith('/admin/')) return updateSupabaseSession(request)
  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg).*)'],
}
