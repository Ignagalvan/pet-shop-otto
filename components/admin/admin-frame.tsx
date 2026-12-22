'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  Boxes, FileSpreadsheet, History, LayoutDashboard, LogOut, Menu, PackagePlus,
  PackageSearch, Settings, ShoppingBag, Users, X,
} from 'lucide-react'
import { Logo } from '@/components/logo'
import { cn } from '@/lib/utils'

const links = [
  { href: '/admin', label: 'Resumen', icon: LayoutDashboard },
  { href: '/admin/productos', label: 'Productos', icon: PackageSearch },
  { href: '/admin/importar', label: 'Importar Excel', icon: FileSpreadsheet },
  { href: '/admin/pedidos', label: 'Pedidos', icon: ShoppingBag },
  { href: '/admin/pedidos-especiales', label: 'A pedido', icon: PackagePlus },
  { href: '/admin/clientes', label: 'Clientes', icon: Users },
  { href: '/admin/historial', label: 'Historial', icon: History },
  { href: '/admin/configuracion', label: 'Configuración', icon: Settings },
]
const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'

type NavigationProps = {
  pathname: string
  worksheetEnabled: boolean
  newOrderCount: number
  badgeAnimationId: number
  signOut: () => Promise<void>
}

function Navigation({ pathname, worksheetEnabled, newOrderCount, badgeAnimationId, signOut, compact, onNavigate }: NavigationProps & {
  compact: boolean
  onNavigate?: () => void
}) {
  const badgeLabel = `${newOrderCount} ${newOrderCount === 1 ? 'pedido nuevo' : 'pedidos nuevos'}`
  return (
    <>
      <nav aria-label="Administración" className={cn('min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain py-2', compact ? 'px-2' : 'px-3')}>
        {links.map(({ href, label, icon: Icon }) => {
          if (worksheetEnabled && href === '/admin/importar') return null
          const active = pathname === href || (href !== '/admin' && pathname.startsWith(href + '/'))
          const name = worksheetEnabled && href === '/admin/productos' ? 'Planilla' : label
          const hasBadge = href === '/admin/pedidos' && newOrderCount > 0
          return (
            <Link
              key={href}
              href={href}
              onNavigate={onNavigate}
              title={compact ? name : undefined}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex min-h-11 items-center rounded-xl text-sm font-bold transition-colors', focusRing,
                compact ? 'justify-center' : 'gap-3 px-3 py-2',
                active ? 'bg-primary text-white' : 'text-foreground/75 hover:bg-primary/8 hover:text-primary',
              )}
            >
              <Icon className="size-5 shrink-0" aria-hidden="true" />
              <span className={compact ? 'sr-only' : undefined}>{name}</span>
              {hasBadge && (
                <>
                  <span aria-hidden="true" key={badgeAnimationId} className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none animate-in zoom-in-75 fade-in duration-300',
                    compact ? 'absolute top-0.5 right-0.5' : 'ml-auto',
                    active ? 'bg-white text-destructive' : 'bg-destructive text-white',
                  )}>
                    {compact ? newOrderCount > 99 ? '99+' : newOrderCount : badgeLabel}
                  </span>
                  <span className="sr-only">{badgeLabel}</span>
                </>
              )}
            </Link>
          )
        })}
      </nav>
      <div className={cn('shrink-0 border-t', compact ? 'p-2' : 'p-3')}>
        <button
          type="button"
          onClick={() => void signOut()}
          title={compact ? 'Cerrar sesión' : undefined}
          className={cn(
            'flex min-h-11 w-full items-center rounded-xl text-sm font-bold text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive',
            focusRing, compact ? 'justify-center' : 'gap-3 px-3 py-2',
          )}
        >
          <LogOut className="size-5 shrink-0" aria-hidden="true" />
          <span className={compact ? 'sr-only' : undefined}>Cerrar sesión</span>
        </button>
      </div>
    </>
  )
}

export function AdminFrame({ children, ...navigation }: NavigationProps & { children: ReactNode }) {
  const [expanded, setExpanded] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const drawer = useRef<HTMLDialogElement>(null)
  const toggleLabel = expanded ? 'Achicar menú' : 'Ampliar menú'

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 80rem)')
    function closeOnDesktop() {
      if (desktop.matches) drawer.current?.close()
    }
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [])

  function openDrawer() {
    if (!drawer.current || drawer.current.open) return
    drawer.current.showModal()
    setDrawerOpen(true)
  }
  const closeDrawer = () => drawer.current?.close()

  return (
    <div className={cn('min-h-dvh xl:grid', expanded ? 'xl:grid-cols-[220px_minmax(0,1fr)]' : 'xl:grid-cols-[64px_minmax(0,1fr)]')}>
      <aside className="sticky top-0 hidden h-dvh min-w-0 flex-col border-r bg-white xl:flex" aria-label="Menú lateral del dueño">
        <div className={cn('flex h-16 shrink-0 items-center border-b', expanded ? 'justify-between px-3' : 'justify-center')}>
          {expanded && <Logo compact className={focusRing} />}
          <button type="button" className={cn('grid size-10 place-items-center rounded-xl hover:bg-primary/8', focusRing)}
            aria-label={toggleLabel} title={toggleLabel} aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
            <Menu className="size-5" aria-hidden="true" />
          </button>
        </div>
        <Navigation {...navigation} compact={!expanded} />
      </aside>

      <dialog ref={drawer} id="admin-mobile-menu" aria-label="Navegación del dueño"
        className="fixed top-0 left-0 m-0 h-dvh max-h-none w-[min(86vw,300px)] max-w-none border-0 bg-white p-0 shadow-2xl backdrop:bg-foreground/35"
        onClose={() => setDrawerOpen(false)} onClick={event => { if (event.target === event.currentTarget) closeDrawer() }}>
        <div className="flex h-full flex-col">
          <div className="flex h-16 shrink-0 items-center justify-between border-b px-4">
            <Logo className={focusRing} />
            <button type="button" onClick={closeDrawer} className={cn('grid size-10 shrink-0 place-items-center rounded-xl', focusRing)} aria-label="Cerrar menú">
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          <Navigation {...navigation} compact={false} onNavigate={closeDrawer} />
        </div>
      </dialog>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-white/95 px-4 backdrop-blur">
          <button type="button" onClick={openDrawer} className={cn('grid size-10 shrink-0 place-items-center rounded-xl border xl:hidden', focusRing)}
            aria-label="Abrir menú" aria-haspopup="dialog" aria-controls="admin-mobile-menu" aria-expanded={drawerOpen}>
            <Menu className="size-5" aria-hidden="true" />
          </button>
          <div className="flex items-center gap-2 text-sm font-extrabold text-primary">
            <Boxes className="size-5 shrink-0" aria-hidden="true" />
            Gestión de Pet Shop Otto
          </div>
        </header>
        {children}
      </div>
    </div>
  )
}
