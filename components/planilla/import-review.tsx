'use client'
import { useMemo, useState } from 'react'
import { type SheetState } from '@/lib/planilla/model'
import { rowProblems, type ImportPreview, type ImportRow } from '@/lib/planilla/review'
import { buttonClass, secondaryClass, fieldClass, Field, Panel, PricingFields } from './fields'

export function ImportReview({ preview, state, busy, commit, close }: { preview: ImportPreview; state: SheetState; busy: boolean; commit: (rows: ImportRow[]) => void; close: () => void }) {
  const [rows, setRows] = useState(preview.rows)
  const [onlyErrors, setOnlyErrors] = useState(true)
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const issues = useMemo(() => new Map(rows.map(r => [r.row, rowProblems(r, state, rows)])), [rows, state])
  const failed = rows.filter(r => issues.get(r.row)!.length).length
  const filtered = rows.filter(r => (!onlyErrors || issues.get(r.row)!.length) && r.name.toLowerCase().includes(query.toLowerCase()))
  const pages = Math.max(1, Math.ceil(filtered.length / 20)), current = Math.min(page, pages - 1)
  const selected = rows.find(r => r.row === editing)
  function change(patch: Partial<ImportRow>) { setRows(current => current.map(r => r.row === editing ? { ...r, ...patch } : r)); setConfirmed(false) }
  return <Panel title="Revisar Excel antes de importar" close={close}>
    <div className="rounded-xl bg-blue-50 p-4 text-sm text-slate-700">{preview.warnings.map(w => <p key={w} className="mb-1">{w}</p>)}</div>
    <div className="my-4 flex flex-wrap items-center gap-4"><strong>{rows.length} filas · {failed} con errores</strong><span>{rows.filter(r => r.variantId).length} actualizaciones · {rows.filter(r => !r.variantId).length} altas</span><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyErrors} onChange={e => { setOnlyErrors(e.target.checked); setPage(0) }} />Solo con errores</label><input aria-label="Buscar fila del Excel" className={`${fieldClass} max-w-xs`} placeholder="Buscar producto" value={query} onChange={e => { setQuery(e.target.value); setPage(0) }} /></div>
    {state.revision !== preview.revision ? <p role="alert" className="mb-3 text-red-700">Los datos cambiaron desde la revisión. Cerrá esta vista y volvé a subir el archivo.</p> : null}
    <div className="max-h-[400px] overflow-auto rounded-xl border"><table className="w-full text-left text-sm"><thead className="sticky top-0 bg-slate-100"><tr>{['Fila', 'Producto', 'Acción', 'Revisión', ''].map((h, i) => <th className="p-3" key={i}>{h}</th>)}</tr></thead><tbody>{filtered.slice(current * 20, current * 20 + 20).map(r => <tr key={r.row} className="border-t align-top"><td className="p-3">{r.row}</td><td className="max-w-sm p-3"><strong>{r.name || 'Sin nombre'}</strong><p className="text-xs text-slate-500">{r.sku}</p></td><td className="p-3">{r.variantId ? 'Actualizar precios, conservar stock' : r.targetProductId ? 'Nueva presentación' : 'Nuevo borrador'}</td><td className="max-w-md p-3"><ul className={issues.get(r.row)!.length ? 'text-red-700' : 'text-emerald-700'}>{issues.get(r.row)!.length ? issues.get(r.row)!.map((s, i) => <li key={i}>{s}</li>) : <li>Lista para importar</li>}</ul></td><td className="p-3"><button className={secondaryClass} onClick={() => setEditing(r.row)}>Revisar</button></td></tr>)}</tbody></table></div>
    <div className="my-3 flex items-center gap-3"><button className={secondaryClass} disabled={!current} onClick={() => setPage(current - 1)}>Anterior</button><span>{current + 1} / {pages}</span><button className={secondaryClass} disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>Siguiente</button></div>
    {selected ? <div className="my-4 grid gap-4 rounded-xl border border-blue-300 p-4"><h3 className="font-bold">Corregir fila {selected.row}</h3>{selected.sourceIssues.length ? <div className="text-sm text-amber-800">Problemas del archivo original: {selected.sourceIssues.join('. ')}. Corregí abajo los valores de trabajo. El archivo original no se modifica.</div> : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Field label="Nombre producto base" value={selected.name} onChange={e => change({ name: e.target.value })} /><Field label="Presentación / nombre de fila" value={selected.label} onChange={e => change({ label: e.target.value })} /><Field label="Código único" value={selected.sku} onChange={e => change({ sku: e.target.value })} /><Field label={selected.variantId ? 'Stock del archivo (no reemplaza el actual)' : 'Stock cerrado inicial'} type="number" min="0" step="1" value={selected.stock} onChange={e => change({ stock: Number(e.target.value) })} /></div>
      <PricingFields value={selected} change={v => change(v)} />
      <label className="grid gap-1 text-sm">Vincular con presentación existente<select className={fieldClass} value={selected.variantId} onChange={e => { const v = state.variants.find(v => v.id === e.target.value); change({ variantId: v?.id ?? '', productId: v?.productId ?? '', targetProductId: '', confirmedMatch: false }) }}><option value="">Es una presentación nueva</option>{state.variants.map(v => <option key={v.id} value={v.id}>{v.sku} — {v.label}</option>)}</select></label>
      {!selected.variantId ? <label className="grid gap-1 text-sm">Agrupar como presentación de un producto<select className={fieldClass} value={selected.targetProductId} onChange={e => change({ targetProductId: e.target.value, confirmedMatch: false })}><option value="">Crear producto nuevo (borrador)</option><optgroup label="Productos de esta planilla">{state.products.filter(p => !p.archived).map(p => <option value={p.id} key={p.id}>{p.name}</option>)}</optgroup><optgroup label="Productos nuevos de este Excel">{rows.filter(r => r.row !== selected.row && !r.variantId && !r.targetProductId).map(r => <option key={r.row} value={`row:${r.row}`}>Fila {r.row} · {r.name}</option>)}</optgroup></select></label> : null}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selected.sellsLoose} onChange={e => change({ sellsLoose: e.target.checked })} />Se vende suelto (en altas; saldo inicial pendiente de confirmar)</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selected.confirmedMatch} onChange={e => change({ confirmedMatch: e.target.checked })} />Confirmo que la vinculación es correcta</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selected.resolved} onChange={e => change({ resolved: e.target.checked })} />Revisé y corregí los valores. Recalcular precios desde costo, recargo y redondeo.</label><button className={`${secondaryClass} justify-self-start`} onClick={() => setEditing(null)}>Terminar revisión de esta fila</button>
    </div> : null}
    <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />Confirmo las altas y los cambios de precios. No reemplazar stock existente, metadatos ni publicaciones.</label>
    <button className={`${buttonClass} mt-4`} disabled={busy || failed > 0 || !confirmed || state.revision !== preview.revision} onClick={() => commit(rows)}>Confirmar importación completa</button>
    <p className="mt-2 text-xs text-slate-500">Si una fila falla, no se guarda ninguna. Las filas ausentes no se eliminan. Los productos nuevos se publican después de completar sus datos.</p>
  </Panel>
}
