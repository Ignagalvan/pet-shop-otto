import { notFound } from 'next/navigation'
import { integratedReviewEnabled } from '@/lib/planilla/integrated-guard'
export default async function LocalMessage({ searchParams }: { searchParams: Promise<{ mensaje?: string }> }) {
  if (!integratedReviewEnabled()) notFound()
  const { mensaje } = await searchParams
  return <section className="mx-auto max-w-3xl p-8"><h1 className="text-2xl font-bold">WhatsApp · vista previa local</h1><p className="my-4">No se envió ningún mensaje al dueño. Este es el texto que se prepararía.</p><pre className="whitespace-pre-wrap break-words rounded-xl border bg-white p-5">{mensaje}</pre></section>
}
