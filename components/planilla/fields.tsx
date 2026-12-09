'use client'
import type { InputHTMLAttributes, ReactNode } from 'react'
import { salePrice, type Prices } from '@/lib/planilla/model'
import { roundingSteps } from '@/lib/product-pricing'

export const fieldClass = 'w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100'
export const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-xl bg-[#174a7e] px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50'
export const secondaryClass = 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 disabled:opacity-50'
export const currency = (n: number | null) => n === null ? 'No aplica' : new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 }).format(n)
export function Field({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label className="grid min-w-0 gap-1 text-xs font-bold text-slate-600">{label}<input {...props} value={typeof props.value === 'number' && !Number.isFinite(props.value) ? '' : props.value} className={fieldClass} /></label>
}
export function Panel({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  return <section className="my-5 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm" aria-label={title}><div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-lg font-extrabold">{title}</h2><button onClick={close} className={secondaryClass}>Cerrar</button></div>{children}</section>
}
export function PricingFields({ value, change }: { value: Prices; change: (v: Prices) => void }) {
  return <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
    {([['cost', 'Costo por bolsa / unidad'], ['markup', 'Recargo bolsa (%)'], ['kgMarkup', 'Recargo suelto (%)'], ['weightKg', 'Peso bolsa (kg)']] as const).map(([key, label]) => <Field key={key} label={label} type="number" min="0" step={key === 'weightKg' ? '0.001' : '0.01'} value={value[key] ?? ''} onChange={e => change({ ...value, [key]: e.target.value === '' ? (key === 'weightKg' ? null : NaN) : Number(e.target.value) })} />)}
    <label className="grid gap-1 text-xs font-bold text-slate-600">Redondear hacia arriba<select className={fieldClass} value={value.rounding} onChange={e => change({ ...value, rounding: Number(e.target.value) })}>{roundingSteps.map(n => <option key={n} value={n}>${n}</option>)}</select></label>
    <div className="rounded-xl bg-blue-50 p-3 text-sm"><span className="block text-xs text-slate-600">Precios calculados</span><strong className="block">{currency(salePrice(value))} / bolsa</strong><span>{currency(salePrice(value, true))} / kg</span></div>
  </div>
}
