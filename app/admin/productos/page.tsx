import Image from 'next/image'
import Link from 'next/link'
import { ImageOff, PackageSearch, Pencil, Search } from 'lucide-react'
import { ProductPagination } from '@/components/admin/product-pagination'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { getProductImageUrl } from '@/lib/supabase/storage'
import { ProductSelection, ProductSelectionCheckbox } from '@/components/admin/product-selection'
import { worksheetEnabled } from '@/lib/planilla/feature'
import { integratedReviewEnabled } from '@/lib/planilla/integrated-guard'
import { requireStaff } from '@/lib/supabase/staff'
import { AdminWorksheet } from '@/components/planilla/admin-worksheet'
import type { SheetState } from '@/lib/planilla/model'

export const metadata = { title: 'Administrar productos' }

const PAGE_SIZE = 30

type AdminProduct = {
  loose_inventory: { quantity_kg:number } | null
  id: string
  name: string
  image_path: string | null
  published: boolean
  active: boolean
  featured: boolean
  on_request: boolean
  brands: { name: string } | null
  categories: { name: string } | null
  product_variants: Array<{
    id: string
    presentation: string | null
    package_price: number | null
    kg_price: number | null
    stock_status: 'available' | 'low' | 'out_of_stock' | 'on_request'
    inventory: { quantity: number } | null
    variant_costs: { purchase_cost: number } | null
  }>
}

const currency = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 2,
})

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; estado?: string; pagina?: string; vista?: string }>
}) {
  const params = await searchParams
  if (worksheetEnabled() && params.vista !== 'fichas') {
    const { supabase: local, user } = await requireStaff()
    const { data, error } = await local.rpc('get_admin_worksheet')
    if (error) return <p role="alert" className="p-6 text-red-700">No pudimos leer los productos: {error.message}</p>
    return <AdminWorksheet initial={data as SheetState} owner={user.id} review={integratedReviewEnabled()} />
  }
  const query = params.q?.trim() ?? ''
  const status = params.estado ?? 'todos'
  const requestedPage = Math.max(Number(params.pagina) || 1, 1)
  const supabase = await createSupabaseServerClient()

  const variantRelation =
    status === 'sin-stock' || status === 'stock-bajo'
      ? 'product_variants!inner'
      : 'product_variants'

  let productsQuery = supabase
    .from('products')
    .select(
      `
        id,
        loose_inventory(quantity_kg),
        name,
        image_path,
        published,
        active,
        featured,
        on_request,
        brands ( name ),
        categories ( name ),
        ${variantRelation} (
          id,
          presentation,
          package_price,
          kg_price,
          stock_status,
          inventory ( quantity ),
          variant_costs ( purchase_cost )
        )
      `,
      { count: 'exact' },
    )
    .order('name')

  if (query) productsQuery = productsQuery.ilike('name', `%${query}%`)
  if (status === 'publicados') productsQuery = productsQuery.eq('published', true)
  if (status === 'borradores') productsQuery = productsQuery.eq('published', false)
  if (status === 'sin-imagen') productsQuery = productsQuery.is('image_path', null)
  if (status === 'con-imagen') {
    productsQuery = productsQuery.not('image_path', 'is', null)
  }
  if (status === 'sin-stock') {
    productsQuery = productsQuery.eq('product_variants.stock_status', 'out_of_stock')
  }
  if (status === 'stock-bajo') {
    productsQuery = productsQuery.eq('product_variants.stock_status', 'low')
  }

  const start = (requestedPage - 1) * PAGE_SIZE
  const { data, count, error } = await productsQuery.range(start, start + PAGE_SIZE - 1)

  if (error) {
    return (
      <div className="m-6 rounded-2xl border border-destructive/30 bg-destructive/10 p-5 text-destructive">
        No pudimos cargar el catálogo: {error.message}
      </div>
    )
  }

  const products = (data ?? []) as unknown as AdminProduct[]
  const total = count ?? 0
  const totalPages = Math.max(Math.ceil(total / PAGE_SIZE), 1)
  const page = Math.min(requestedPage, totalPages)

  return (
    <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
      <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-brown">Catálogo</p>
      <h1 className="mt-2 text-3xl font-extrabold">Productos</h1>
      {worksheetEnabled() ? <Link className="mt-3 inline-flex rounded-xl bg-primary px-4 py-2 font-bold text-white" href="/admin/productos">Volver a la planilla de productos</Link> : null}
      <p className="mt-1 text-muted-foreground">
        {total.toLocaleString('es-AR')} resultados encontrados.
      </p>

      <form className="mt-6 grid gap-3 rounded-2xl border bg-white p-4 shadow-sm md:grid-cols-[1fr_220px_auto]">
        {worksheetEnabled() ? <input type="hidden" name="vista" value="fichas" /> : null}
        <label className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          <input
            name="q"
            defaultValue={query}
            placeholder="Buscar por nombre…"
            className="h-11 w-full rounded-xl border bg-background pl-10 pr-4 outline-none focus:border-primary focus:ring-3 focus:ring-primary/10"
          />
        </label>
        <select
          name="estado"
          defaultValue={status}
          className="h-11 rounded-xl border bg-background px-3 outline-none focus:border-primary"
        >
          <option value="todos">Todos los productos</option>
          <option value="borradores">Sin publicar</option>
          <option value="publicados">Publicados</option>
          <option value="sin-imagen">Sin imagen</option>
          <option value="con-imagen">Con imagen</option>
          <option value="sin-stock">Sin stock</option>
          <option value="stock-bajo">Stock bajo</option>
        </select>
        <button className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-bold text-white">
          <PackageSearch className="size-4" />
          Filtrar
        </button>
      </form>

      <ProductSelection key={`${query}:${status}:${page}`} ids={products.map(product => product.id)}>
      <div className="mt-5 min-w-0 overflow-hidden rounded-2xl border bg-white shadow-sm">
        <div className="hidden grid-cols-[minmax(0,1fr)_100px_70px_110px_100px_110px] gap-3 border-b bg-muted/55 px-5 py-3 text-xs font-extrabold uppercase tracking-wide text-muted-foreground xl:grid">
          <span>Producto</span>
          <span>Marca</span>
          <span>Stock</span>
          <span>Venta</span>
          <span>Estado</span>
          <span />
        </div>

        {products.length ? (
          <div className="divide-y">
            {products.map((product) => {
              const variant = product.product_variants[0]
              const stock = variant?.inventory?.quantity ?? 0
              const imageUrl = getProductImageUrl(product.image_path)
              return (
                <article
                  key={product.id}
                  className="grid min-w-0 gap-3 p-4 transition hover:bg-primary/[0.025] xl:grid-cols-[minmax(0,1fr)_100px_70px_110px_100px_110px] xl:items-center xl:gap-3 xl:px-5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <ProductSelectionCheckbox id={product.id} name={product.name} />
                    <div className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-background">
                      {imageUrl ? (
                        <Image
                          src={imageUrl}
                          alt=""
                          fill
                          sizes="48px"
                          className="object-contain"
                        />
                      ) : (
                        <ImageOff className="size-5 text-muted-foreground/55" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <Link href={`/admin/productos/${product.id}`} className="block break-words font-extrabold text-primary underline-offset-2 hover:underline">{product.name}</Link>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {variant?.presentation || product.categories?.name || 'Sin presentación'}
                      </p>
                    </div>
                  </div>
                  <p className="break-words text-sm">
                    <span className="mr-1 text-xs text-muted-foreground xl:hidden">Marca:</span>
                    {product.brands?.name || 'Sin marca'}
                  </p>
                  <p className="text-sm font-bold">
                    <span
                      className={`mr-2 inline-block size-2 rounded-full ${
                        stock <= 0 ? 'bg-promo' : stock <= 3 ? 'bg-amber-500' : 'bg-success'
                      }`}
                    />
                    {stock.toLocaleString('es-AR')}
                    <span className="block text-xs font-normal text-muted-foreground">cerradas</span>
                    <span className="mt-1 block text-xs font-bold">{Number(product.loose_inventory?.quantity_kg??0).toLocaleString('es-AR')} kg sueltos</span>
                  </p>
                  <p className="break-words font-extrabold">
                    {variant?.package_price === null || variant?.package_price === undefined
                      ? '—'
                      : currency.format(variant.package_price)}
                  </p>
                  <div>
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-extrabold ${
                        product.published
                          ? 'bg-success/10 text-success'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {product.published ? 'Publicado' : 'Borrador'}
                    </span>
                  </div>
                  <Link
                    href={`/admin/productos/${product.id}`}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 font-bold text-white transition hover:bg-primary/90"
                    aria-label={`Editar ${product.name}`}
                  >
                    <Pencil className="size-4" />
                    Editar
                  </Link>
                </article>
              )
            })}
          </div>
        ) : (
          <div className="p-10 text-center text-muted-foreground">
            No encontramos productos con esos filtros.
          </div>
        )}
      </div>
      </ProductSelection>

      <ProductPagination
        view={worksheetEnabled() ? 'fichas' : undefined}
        currentPage={page}
        totalPages={totalPages}
        query={query}
        status={status}
      />
    </div>
  )
}
