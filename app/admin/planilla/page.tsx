import { notFound, redirect } from 'next/navigation'
import { worksheetEnabled } from '@/lib/planilla/feature'
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Planilla de productos' }
export default async function WorksheetPage() {
  if (!worksheetEnabled()) notFound()
  redirect('/admin/productos')
}
