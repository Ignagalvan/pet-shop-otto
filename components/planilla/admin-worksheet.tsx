import type { SheetState } from '@/lib/planilla/model'
import { WorkbookPanel } from './workbook-panel'

export function AdminWorksheet({ initial,owner,review=false }: { initial: SheetState;owner?:string;review?:boolean }) {
  return <WorkbookPanel initial={initial} owner={owner} review={review} />
}
