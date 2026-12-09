'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FileSpreadsheet, Package, History, ShoppingBag, Upload, Download, Plus, RefreshCw, ShieldCheck } from 'lucide-react'
import { loosePrice, publicationIssues, salePrice, type SheetCommand, type SheetProduct, type SheetState, type SheetVariant } from '@/lib/planilla/model'
import { type ImportPreview, type ImportRow } from '@/lib/planilla/review'
import { ImportReview } from './import-review'
import { MovementEditor, ProductEditor, VariantEditor } from './editors'
import { buttonClass, secondaryClass, fieldClass, currency, Field } from './fields'
import { PlanillaRow } from './table-row'

type Editor = { kind: 'product'; product?: SheetProduct; revision: number } | { kind: 'variant'; product: SheetProduct; variant?: SheetVariant; revision: number } | { kind: 'movement'; variant: SheetVariant; revision: number }
const endpoint = '/api/planilla-local'
const eventNames: Record<string, string> = { product: 'Producto', variant: 'Precios / presentación', import: 'Importación Excel', incoming: 'Ingreso proveedor', open: 'Abrir bolsa', adjust_bag: 'Ajuste cerrado', adjust_loose: 'Ajuste suelto', order: 'Venta / reserva', order_status: 'Estado pedido', payment: 'Confirmación de cobro', publish: 'Publicación', archive: 'Archivo', loose_basis: 'Configuración suelto', move_variant: 'Agrupar presentación' }
export function PlanillaWorkspace({ initial }: { initial: SheetState }) {
  const [state, setState] = useState(initial), [tab, setTab] = useState('planilla')
  const [editor, setEditor] = useState<Editor | null>(null), [preview, setPreview] = useState<ImportPreview | null>(null)
  const [query, setQuery] = useState(''), [page, setPage] = useState(0), [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(''), [error, setError] = useState('')
  const pending = useRef<{ key: string; id: string; revision: number } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const refresh = useCallback(async () => {
    try {
      const response = await fetch(endpoint, { cache: 'no-store' }), data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setState(current => data.revision >= current.revision ? data : current)
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo actualizar') }
  }, [])
  useEffect(() => {
    const timer = setInterval(() => void refresh(), 5000)
    const focus = () => void refresh()
    window.addEventListener('focus', focus)
    return () => { clearInterval(timer); window.removeEventListener('focus', focus) }
  }, [refresh])
  async function mutate(command: SheetCommand, revision = state.revision) {
    return send({ command }, revision)
  }
  async function send(payload: object, revision: number) {
    if (busy) return false
    const key = JSON.stringify(payload)
    if (!pending.current || pending.current.key !== key) pending.current = { key, id: crypto.randomUUID(), revision }
    const operation = pending.current
    setBusy(true); setError(''); setNotice('')
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, operationId: operation.id, revision: operation.revision }) })
      const data = await response.json()
      if (!response.ok) { pending.current = null; throw new Error(data.error) }
      setState(current => data.revision >= current.revision ? data : current); setNotice('Guardado en la copia local. Producción no se modificó.'); pending.current = null
      return true
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar. Podés reintentar sin duplicar la operación.'); return false }
    finally { setBusy(false) }
  }
  async function upload(file?: File) {
    if (!file || busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      const form = new FormData(); form.set('file', file)
      const response = await fetch(endpoint, { method: 'POST', body: form }), data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setPreview(data); setEditor(null); setTab('planilla')
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo revisar el archivo') }
    finally { setBusy(false); if (fileInput.current) fileInput.current.value = '' }
  }
  async function importRows(rows: ImportRow[]) {
    if (!preview) return
    if (await send({ type: 'import', digest: preview.digest, rows }, preview.revision)) setPreview(null)
  }
  const filtered = useMemo(() => state.variants.filter(v => {
    const p = state.products.find(p => p.id === v.productId)!
    return `${p.name} ${v.label} ${v.sku}`.toLowerCase().includes(query.toLowerCase())
  }), [state, query])
  const pages = Math.max(1, Math.ceil(filtered.length / 25)), current = Math.min(page, pages - 1)
  const tabs = [{ key: 'planilla', label: 'Planilla', icon: FileSpreadsheet }, { key: 'productos', label: 'Productos', icon: Package }, { key: 'pedidos', label: 'Pedidos de prueba', icon: ShoppingBag }, { key: 'historial', label: 'Historial', icon: History }]
  return <div className="min-h-dvh text-slate-900">
    <div className="border-b border-amber-300 bg-amber-100 px-5 py-2 text-center text-sm font-bold text-amber-950">REVISIÓN LOCAL · Sin conexión con Supabase, cobros ni WhatsApp reales · No desplegado</div>
    <div className="mx-auto grid max-w-[1800px] lg:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="border-b bg-white p-5 lg:min-h-[calc(100dvh-40px)] lg:border-r"><div className="mb-7 flex items-center gap-2 text-lg font-extrabold text-[#174a7e]"><ShieldCheck />Pet Shop Otto</div><nav className="flex flex-wrap gap-2 lg:grid" aria-label="Panel de revisión local">{tabs.map(t => <button key={t.key} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold ${tab === t.key ? 'bg-blue-50 text-blue-900' : 'text-slate-600 hover:bg-slate-50'}`} onClick={() => { setTab(t.key); setEditor(null); setQuery(''); setPage(0) }}><t.icon size={18} />{t.label}</button>)}</nav><p className="mt-8 text-xs leading-relaxed text-slate-500">Planilla y Productos usan el mismo registro local. Los saldos se actualizan con movimientos. Esta revisión no sincroniza el archivo de Microsoft 365.</p></aside>
      <main className="min-w-0 px-4 py-6 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-widest text-slate-500">Administración · revisión {state.revision}</p><h1 className="mt-1 text-3xl font-extrabold">{tabs.find(t => t.key === tab)?.label}</h1><p className="mt-2 text-sm text-slate-500">Una sola información para precios, productos y stock.</p></div><button className={secondaryClass} disabled={busy} onClick={() => void refresh()}><RefreshCw size={16} />Actualizar datos</button></div>
        <div className="my-5 grid grid-cols-2 gap-3 xl:grid-cols-4">{[['Productos', state.products.filter(p => !p.archived).length], ['Bolsas / unidades disponibles', state.variants.reduce((n, v) => n + v.stock, 0)], ['Suelto disponible (kg)', Number(state.products.reduce((n, p) => n + (p.looseKg ?? 0), 0).toFixed(3))], ['Pedidos reservados', state.orders.filter(o => o.status === 'reserved').length]].map(([label, value]) => <div className="rounded-2xl border bg-white p-4" key={label}><p className="text-xs font-bold text-slate-500">{label}</p><strong className="mt-2 block text-2xl">{value}</strong></div>)}</div>
        {error ? <p role="alert" className="my-4 break-words rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p> : null}
        {notice ? <p role="status" className="my-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p> : null}
        {tab === 'planilla' || tab === 'productos' ? <div className="flex flex-wrap gap-3"><button className={buttonClass} disabled={busy} onClick={() => setEditor({ kind: 'product', revision: state.revision })}><Plus size={17} />Nuevo producto</button><button disabled={busy} className={secondaryClass} onClick={() => fileInput.current?.click()}><Upload size={17} />Revisar Excel</button><a className={secondaryClass} href={`${endpoint}?export=1`}><Download size={17} />Descargar Excel actualizado</a><input ref={fileInput} type="file" accept=".xlsx" className="hidden" aria-label="Importar Excel OTTO" onChange={e => void upload(e.target.files?.[0])} /></div> : null}
        {busy ? <p role="status" className="my-3 text-sm text-blue-800">Procesando…</p> : null}
        {preview ? <ImportReview preview={preview} state={state} busy={busy} commit={importRows} close={() => setPreview(null)} /> : null}
        {editor && editor.revision !== state.revision ? <p className="my-3 text-sm text-amber-800">Los datos cambiaron desde que abriste este formulario. Cerralo y volvé a editar para evitar sobrescribir cambios.</p> : null}
        {editor?.kind === 'product' ? <ProductEditor key={`p-${editor.product?.id ?? 'new'}`} product={editor.product} busy={busy} close={() => setEditor(null)} save={c => mutate(c, editor.revision)} /> : null}
        {editor?.kind === 'variant' ? <VariantEditor key={`v-${editor.variant?.id ?? editor.product.id}`} product={editor.product} products={state.products} variant={editor.variant} busy={busy} close={() => setEditor(null)} save={c => mutate(c, editor.revision)} /> : null}
        {editor?.kind === 'movement' ? <MovementEditor key={`m-${editor.variant.id}`} variant={editor.variant} state={state} busy={busy} close={() => setEditor(null)} save={c => mutate(c, editor.revision)} /> : null}
        {tab === 'planilla' ? <>
          <div className="my-5"><input aria-label="Buscar producto en planilla" placeholder="Buscar por producto, presentación o código…" className={`${fieldClass} max-w-lg`} value={query} onChange={e => { setQuery(e.target.value); setPage(0) }} /></div>
          <div className="overflow-x-auto rounded-2xl border bg-white"><table className="w-full min-w-[1650px] text-sm"><thead className="bg-[#174a7e] text-xs text-white"><tr>{['Producto / presentación', 'Stock cerrado disponible', 'Costo compra', 'Valor stock cerrado', 'Recargo bolsa', 'Venta bolsa', 'Recargo kg', 'Peso bolsa', 'Venta / kg', 'Suelto disponible', 'Salidas bolsas¹', 'Bolsas abiertas¹', 'Ingresos¹', 'Redondeo', 'Acciones'].map(h => <th key={h} className="p-3 text-right first:sticky first:left-0 first:z-20 first:bg-[#174a7e] first:text-left last:text-left">{h}</th>)}</tr></thead><tbody>{filtered.slice(current * 25, current * 25 + 25).map(v => <PlanillaRow key={v.id} variant={v} state={state} busy={busy} save={mutate} stock={() => setEditor({ kind: 'movement', variant: v, revision: state.revision })} details={() => setEditor({ kind: 'variant', product: state.products.find(p => p.id === v.productId)!, variant: v, revision: state.revision })} />)}</tbody></table>{!filtered.length ? <Empty /> : null}</div><p className="mt-2 text-xs text-slate-500">¹ Contadores desde el alta en la app; salidas incluyen reservas. Los ajustes tienen su propio historial. ² El suelto es compartido entre presentaciones del mismo producto: no se suma dos veces. Su precio usa la bolsa base elegida en Productos.</p>
          <div className="my-4 flex items-center gap-3"><button className={secondaryClass} disabled={!current} onClick={() => setPage(current - 1)}>Anterior</button><span className="text-sm">{current + 1} / {pages} · {filtered.length} presentaciones</span><button className={secondaryClass} disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>Siguiente</button></div>
        </> : null}
        {tab === 'productos' ? <div className="mt-5 grid gap-4">{!state.products.length ? <Empty /> : state.products.map(p => <article key={p.id} className="min-w-0 rounded-2xl border bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-extrabold">{p.name}</h2><p className="text-sm text-slate-500">{p.brand || 'Sin marca'} · {p.category || 'Sin categoría'} · {p.archived ? 'Archivado' : p.published ? 'Publicado' : 'Borrador'}</p></div><div className="flex flex-wrap gap-2"><button disabled={busy} className={secondaryClass} onClick={() => setEditor({ kind: 'product', product: p, revision: state.revision })}>Editar producto</button><button disabled={busy || p.archived} className={secondaryClass} onClick={() => setEditor({ kind: 'variant', product: p, revision: state.revision })}>Agregar presentación</button><button disabled={busy || p.archived} className={secondaryClass} onClick={() => void mutate({ type: 'publish', productId: p.id, published: !p.published })}>{p.published ? 'Despublicar' : 'Publicar en copia local'}</button><button disabled={busy} className={secondaryClass} onClick={() => void mutate({ type: 'archive', productId: p.id, archived: !p.archived })}>{p.archived ? 'Reactivar' : 'Archivar'}</button></div></div><p className="my-3 text-sm">{p.description || 'Sin descripción'}</p>{!p.published && !p.archived ? <p className="mb-3 text-xs text-amber-800">{publicationIssues(state, p).join(' · ') || 'Datos completos para publicar'}</p> : null}<div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-xs font-bold text-slate-600">Bolsa base para el precio suelto<select disabled={busy || p.archived} className={fieldClass} value={p.looseBasis ?? ''} onChange={e => void mutate({ type: 'loose_basis', productId: p.id, variantId: e.target.value || null })}><option value="">No vender suelto</option>{state.variants.filter(v => v.productId === p.id && v.weightKg).map(v => <option key={v.id} value={v.id}>{v.label} · {currency(salePrice(v, true))} / kg</option>)}</select></label><div className="rounded-xl bg-blue-50 p-3 text-sm">Suelto: {p.looseBasis ? `${currency(loosePrice(state, p))} / kg · ${p.looseKg === null ? 'Confirmar saldo inicial desde Stock / venta' : `${p.looseKg} kg disponibles`}` : 'No habilitado'}</div></div><div className="mt-3 flex flex-wrap gap-2">{state.variants.filter(v => v.productId === p.id).map(v => <button disabled={busy} className={secondaryClass} key={v.id} onClick={() => setEditor({ kind: 'variant', product: p, variant: v, revision: state.revision })}>{v.label} · {currency(salePrice(v))} · {v.stock} disponibles · Editar</button>)}</div></article>)}</div> : null}
        {tab === 'pedidos' ? <LocalOrders state={state} busy={busy} save={mutate} /> : null}
        {tab === 'historial' ? <div className="mt-5 grid gap-3">{!state.events.length ? <p>No hay movimientos todavía.</p> : [...state.events].reverse().map(event => <article className="rounded-xl border bg-white p-4" key={event.id}><div className="flex flex-wrap justify-between gap-2"><strong>{eventNames[event.kind] ?? event.kind}</strong><time className="text-xs text-slate-500">{new Date(event.at).toLocaleString('es-AR')}</time></div><p className="mt-1 text-sm">{event.reason}</p><p className="text-xs text-slate-500">{state.products.find(p => p.id === event.productId)?.name}</p><details className="mt-2 text-xs"><summary className="cursor-pointer text-blue-800">Ver antes y después</summary><pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all">{JSON.stringify({ antes: event.before, despues: event.after }, null, 2)}</pre></details></article>)}</div> : null}
      </main>
    </div>
  </div>
}
function Empty() { return <p className="p-10 text-center text-sm text-slate-500">Todavía no hay productos. Revisá el Excel o creá un producto y agregale sus presentaciones.</p> }
function LocalOrders({ state, busy, save }: { state: SheetState; busy: boolean; save: (c: SheetCommand) => Promise<boolean> }) {
  const [variantId, setVariantId] = useState(''), [mode, setMode] = useState<'bag' | 'loose'>('bag'), [quantity, setQuantity] = useState('1')
  const [paymentReason, setPaymentReason] = useState('')
  const v = state.variants.find(v => v.id === variantId), p = state.products.find(p => p.id === v?.productId)
  return <div className="mt-5 grid gap-5"><form className="grid gap-4 rounded-2xl border bg-white p-5" onSubmit={e => { e.preventDefault(); void save({ type: 'order', variantId, mode, quantity: Number(quantity), channel: 'web' }) }}><h2 className="font-bold">Simular compra web (sin cobros ni mensajes)</h2><p className="text-sm text-slate-500">Solo productos publicados en esta copia. Reserva mercadería, conserva el precio y deja el pago pendiente.</p><div className="grid gap-3 sm:grid-cols-3"><label className="grid gap-1 text-sm">Producto / presentación<select required className={fieldClass} value={variantId} onChange={e => setVariantId(e.target.value)}><option value="">Elegí una presentación</option>{state.variants.filter(v => state.products.find(p => p.id === v.productId)?.published).map(v => <option key={v.id} value={v.id}>{v.label} · {v.stock} bolsas disponibles</option>)}</select></label><label className="grid gap-1 text-sm">Modalidad<select className={fieldClass} value={mode} onChange={e => setMode(e.target.value as typeof mode)}><option value="bag">Bolsa cerrada / unidad</option><option value="loose">Suelto (kg)</option></select></label><Field label="Cantidad (suelto: 0,5 = 500 g)" type="number" min="0.001" step={mode === 'bag' ? '1' : '0.001'} required value={quantity} onChange={e => setQuantity(e.target.value)} /></div>{v && p ? <p className="text-sm">Precio: {currency(mode === 'bag' ? salePrice(v) : loosePrice(state, p))} · Total: {currency(Math.round((mode === 'bag' ? salePrice(v) ?? 0 : loosePrice(state, p) ?? 0) * Number(quantity) * 100) / 100)}</p> : null}<button disabled={busy || !v} className={`${buttonClass} justify-self-start`}>Crear pedido local de prueba</button></form>
    <Field label="Referencia del cobro (obligatoria antes de marcar un pago)" value={paymentReason} onChange={e => setPaymentReason(e.target.value)} placeholder="Ej.: efectivo recibido en caja" />
    {[...state.orders].reverse().map(o => { const variant = state.variants.find(v => v.id === o.variantId)!; return <article key={o.id} className="rounded-2xl border bg-white p-5"><strong>{variant.label} · {o.quantity} {o.mode === 'bag' ? 'bolsas/unidades' : 'kg sueltos'}</strong><p className="my-2 text-sm">{o.channel === 'web' ? 'Pedido web simulado' : 'Venta en local'} · {o.status === 'reserved' ? 'Reservado' : o.status === 'completed' ? 'Completado' : 'Cancelado'} · <span className={o.payment === 'paid' ? 'font-bold text-emerald-700' : 'font-bold text-amber-800'}>{o.payment === 'paid' ? 'Cobro confirmado' : 'Pago pendiente'}</span> · {currency(o.total)}</p>{o.status === 'cancelled' && o.payment === 'paid' ? <p className="mb-2 text-sm text-red-700">Este pedido tuvo un cobro: revisar devolución del dinero por separado.</p> : null}<div className="flex flex-wrap gap-2">{o.status === 'reserved' ? <><button disabled={busy} className={secondaryClass} onClick={() => void save({ type: 'order_status', orderId: o.id, status: 'completed' })}>Completar</button><button disabled={busy} className={secondaryClass} onClick={() => void save({ type: 'order_status', orderId: o.id, status: 'cancelled' })}>Cancelar y devolver stock</button></> : o.status === 'cancelled' ? <button disabled={busy} className={secondaryClass} onClick={() => void save({ type: 'order_status', orderId: o.id, status: 'reserved' })}>Reactivar (verifica stock)</button> : null}<button disabled={busy || paymentReason.trim().length < 3 || o.status === 'cancelled'} className={secondaryClass} onClick={() => { if (window.confirm(o.payment === 'paid' ? '¿Corregir el registro del pago a pendiente? No devuelve dinero.' : '¿Confirmás que el dinero fue recibido? Un pedido o comprobante no prueba el cobro.')) void save({ type: 'payment', orderId: o.id, paid: o.payment !== 'paid', reason: paymentReason }) }}>{o.payment === 'paid' ? 'Corregir pago a pendiente' : 'Confirmar cobro recibido'}</button></div></article> })}
  </div>
}
