'use client'
import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { loosePrice, salePrice, priceInput, type Prices, type SheetCommand, type SheetState, type SheetVariant } from '@/lib/planilla/model'
import { roundingSteps } from '@/lib/product-pricing'
import { buttonClass, secondaryClass, fieldClass, currency } from './fields'
import { productDisplay, sheetMoney } from '@/lib/planilla/display'
import sheetStyles from './excel-sheet.module.css'

export function PlanillaRow({ variant: v, state, busy, save, stock, details, compact = false, excel = false, rowNumber, editingId, onEditingChange }: { variant: SheetVariant; state: SheetState; busy: boolean; save: (c: SheetCommand, revision: number) => Promise<boolean>; stock: () => void; details: () => void; compact?: boolean; excel?: boolean; rowNumber?: number; editingId?: string | null; onEditingChange?: (id: string | null) => void }) {
  const p = state.products.find(p => p.id === v.productId)!
  const [draft, setDraft] = useState<Prices | null>(null), [revision, setRevision] = useState(state.revision)
  const data = draft ?? v
  const [focusKey, setFocusKey] = useState('cost')
  const blocked = busy || p.archived || Boolean(editingId && editingId !== v.id)
  const conflict = Boolean(draft && state.revision !== revision)
  const valid = priceInput.safeParse(data).success && salePrice(data) !== null && (p.looseBasis !== v.id || salePrice(data, true) !== null)
  function begin(key = 'cost') {
    if (blocked) return
    setDraft({ cost: v.cost, markup: v.markup, kgMarkup: v.kgMarkup, rounding: v.rounding, weightKg: v.weightKg })
    setRevision(state.revision); setFocusKey(key); onEditingChange?.(v.id)
  }
  function discard() { setDraft(null); onEditingChange?.(null) }
  async function commit() {
    if (!draft || blocked || conflict || !valid) return
    if (await save({ type: 'variant', id: v.id, productId: p.id, data: { ...draft, sku: v.sku, label: v.label } }, revision)) discard()
  }
  function numeric(key: 'cost' | 'markup' | 'kgMarkup' | 'weightKg', label: string, display: ReactNode) {
    return draft ? <input autoFocus={focusKey === key} disabled={busy || conflict} aria-label={`${label} de ${v.label}`} className={`${fieldClass} ${compact ? '!px-1 !text-xs' : 'w-28'} text-right tabular-nums`} type="number" min="0" step={key === 'weightKg' ? '0.001' : '0.01'} value={data[key] === null || !Number.isFinite(data[key]) ? '' : data[key]!} onFocus={e => e.currentTarget.select()} onChange={e => setDraft({ ...data, [key]: e.target.value === '' ? key === 'weightKg' ? null : NaN : Number(e.target.value) })} /> : excel ? <button type="button" className={sheetStyles.editableCell} disabled={blocked} title={`Editar ${label.toLowerCase()}`} aria-label={`Editar ${label.toLowerCase()} de ${v.label}`} onClick={() => begin(key)}>{display}</button> : display
  }
  const kgPrice = draft && p.looseBasis === v.id ? salePrice(data, true) : loosePrice(state, p)
  const display = productDisplay(p, v)
  const roundControl = draft ? <select autoFocus={focusKey === 'rounding'} disabled={busy || conflict} aria-label={`Redondeo de ${v.label}`} className={`${fieldClass} ${compact ? '!px-1 !text-xs' : 'w-24'}`} value={data.rounding} onChange={e => setDraft({ ...data, rounding: Number(e.target.value) })}>{roundingSteps.map(step => <option key={step} value={step}>${step}</option>)}</select> : excel ? <button className={sheetStyles.editableCell} disabled={blocked} aria-label={`Editar redondeo de ${v.label}`} title="Redondear hacia arriba al próximo múltiplo elegido" onClick={() => begin('rounding')}>${v.rounding}</button> : <span>${v.rounding}</span>
  const cells: ReactNode[] = compact ? [
    <strong key="stock">{v.stock}</strong>, numeric('cost', 'Costo', sheetMoney(data.cost)),
    numeric('markup', 'Recargo bolsa', `${data.markup}%`),
    <strong key="price" className="text-primary">{sheetMoney(draft ? salePrice(data) : v.actualPackagePrice ?? salePrice(data))}</strong>,
    roundControl,
    p.looseBasis ? <div key="loose" className="text-xs leading-relaxed"><strong className="block">{kgPrice && kgPrice > 0 ? `${sheetMoney(kgPrice)} / kg` : 'Falta fijar precio'}</strong><span className="text-muted-foreground">{p.looseKg === null ? 'Saldo sin confirmar' : `${p.looseKg.toLocaleString('es-AR')} kg disponibles`}</span></div> : <span key="none" className="text-xs text-muted-foreground">No habilitado</span>,
  ] : [
    v.stock, numeric('cost', 'Costo', currency(data.cost)), currency(v.stock * data.cost),
    numeric('markup', 'Recargo bolsa', excel ? <span>{sheetMoney(data.cost * data.markup / 100)}<small className="block">{data.markup}% sobre costo</small></span> : `${data.markup}%`), <strong key="price">{currency(draft ? salePrice(data) : v.actualPackagePrice ?? salePrice(data))}</strong>,
    numeric('kgMarkup', 'Recargo suelto', p.looseBasis ? excel ? <span>{sheetMoney(data.cost * data.kgMarkup / 100)}<small className="block">{data.kgMarkup}% sobre costo</small></span> : `${data.kgMarkup}%` : '—'),
    numeric('weightKg', 'Peso de bolsa', data.weightKg ? `${data.weightKg} kg` : '—'),
    currency(kgPrice), v.sold, v.opened, v.incoming,
    roundControl,
    p.looseBasis ? p.looseKg === null ? 'Sin confirmar' : `${p.looseKg} kg` : 'No habilitado',
  ]
  const roles = compact ? ['stock','cost','markup','sale','rounding','kgSale'] : ['stock','cost','value','markup','sale','kgMarkup','weight','kgSale','sold','opened','incoming','rounding','loose']
  return <tr data-editing={Boolean(draft)} className={`border-b align-middle ${draft ? 'bg-amber-50' : 'hover:bg-blue-50/40'}`} onKeyDown={e => {
    if (!draft || busy || !(e.target instanceof HTMLInputElement)) return
    if (e.key === 'Enter') { e.preventDefault(); void commit() }
    if (e.key === 'Escape') { e.preventDefault(); discard() }
  }}>
    {excel ? <td className={sheetStyles.rowNumber}>{rowNumber}</td> : null}
    <th scope="row" className={`${compact ? 'break-words px-3 py-3' : 'min-w-[220px] max-w-[260px] border-r p-3'} ${excel ? sheetStyles.productCell : ''} bg-white text-left font-normal`}>{excel ? <Link href={`/admin/productos/${p.id}`} onClick={e => { if (editingId || draft) e.preventDefault() }} title="Abrir ficha: foto, descripción y publicación" className="block font-bold leading-snug underline decoration-dotted underline-offset-4">{display.title}</Link> : <strong className="block leading-snug">{display.title}</strong>}<span className="mt-1 block text-xs text-slate-600">{display.presentation}{display.sku ? ` · Cód. ${display.sku}` : ''}</span><span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${p.archived ? 'bg-red-50 text-red-700' : p.published ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{p.archived ? 'Archivado' : p.published ? 'Publicado' : 'Borrador'}</span>{draft ? <span className="block text-xs font-bold text-amber-800">Cambios sin guardar</span> : null}</th>
    {cells.map((value, i) => <td data-column={roles[i]} className={`${compact ? 'break-words px-2 py-3 text-xs lg:text-[13px]' : 'whitespace-nowrap p-3'} text-right tabular-nums`} key={i}>{value}</td>)}
    <td className={excel ? sheetStyles.actionsCell : 'p-3'}><div className="flex flex-wrap gap-1 [&>button]:rounded-lg [&>button]:px-2 [&>button]:py-2 [&>button]:text-xs">
      {draft ? <><button className={buttonClass} disabled={blocked || conflict || !valid} onClick={() => void commit()}>Guardar fila</button><button className={secondaryClass} disabled={busy} onClick={discard}>Descartar</button>{conflict ? <span role="alert" className="text-xs text-red-700">Los datos cambiaron. Descartá y volvé a editar.</span> : !valid ? <span role="alert" className="text-xs text-red-700">Revisá los importes y el peso. No se guardó la fila.</span> : null}</> : <><button aria-label={`Editar precios de ${p.name}`} className={secondaryClass} disabled={blocked} onClick={() => begin()}>{compact ? 'Editar' : 'Editar fila'}</button><button className={secondaryClass} disabled={blocked} title="Ingresar mercadería, abrir bolsas o registrar una venta" onClick={stock}>{compact ? 'Stock' : 'Stock / venta'}</button><button aria-label={`Más opciones de ${p.name}`} title="Presentación, recargo por kilo y agrupamiento" className={secondaryClass} disabled={blocked} onClick={details}>{compact ? 'Más' : 'Presentación / agrupar'}</button></>}
    </div></td>
  </tr>
}
