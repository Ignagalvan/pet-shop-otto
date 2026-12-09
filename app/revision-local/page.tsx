import { notFound } from 'next/navigation'
import { localLabEnabled, readLocalSheet } from '@/lib/planilla/local-store'
import { PlanillaWorkspace } from '@/components/planilla/workspace'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Revisión local de planilla', robots: { index: false, follow: false } }
export default async function LocalSheetPage() {
  if (!localLabEnabled()) notFound()
  return <PlanillaWorkspace initial={await readLocalSheet()} />
}
