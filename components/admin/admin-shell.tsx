'use client'

import type { ReactNode } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { AdminFrame } from './admin-frame'
import { useToast } from '@/components/toast-provider'
import { createSupabaseBrowserClient } from '@/lib/supabase/client'

type LiveOrder = {
  id?: string
  order_number?: number
  status?: string
  payment_status?: string
  created_at?: string
}

const orderStatusNotifications: Record<
  string,
  { label: string; variant: 'success' | 'error' | 'info' | 'warning' }
> = {
  pending: { label: 'Nuevo', variant: 'warning' },
  confirmed: { label: 'Confirmado', variant: 'info' },
  preparing: { label: 'Preparando', variant: 'warning' },
  ready: { label: 'Listo para entregar', variant: 'success' },
  completed: { label: 'Completado', variant: 'success' },
  cancelled: { label: 'Cancelado', variant: 'error' },
}

function displayLiveOrderNumber(order: LiveOrder) {
  if (!order.order_number) return 'nuevo'
  const year = order.created_at
    ? new Date(order.created_at).getFullYear()
    : new Date().getFullYear()
  return `OTTO-${year}-${String(order.order_number).padStart(6, '0')}`
}

export function AdminShell({
  children,
  initialNewOrderCount,
  worksheetEnabled = false,
}: {
  children: ReactNode
  initialNewOrderCount: number
  worksheetEnabled?: boolean
}) {
  const pathname = usePathname()
  const router = useRouter()
  const { toast } = useToast()
  const [newOrderCount, setNewOrderCount] = useState(initialNewOrderCount)
  const [badgeAnimationId, setBadgeAnimationId] = useState(0)

  useEffect(() => {
    router.prefetch('/admin')
    router.prefetch('/admin/productos')
    router.prefetch('/admin/importar')
    router.prefetch('/admin/pedidos')
    router.prefetch('/admin/pedidos-especiales')
    router.prefetch('/admin/clientes')
    router.prefetch('/admin/historial')
    router.prefetch('/admin/configuracion')
  }, [router])

  useEffect(() => {
    if (pathname === '/admin/login') return

    const supabase = createSupabaseBrowserClient()

    async function refreshNewOrderCount() {
      const { count, error } = await supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending')

      if (!error) setNewOrderCount(count ?? 0)
    }

    function refreshWhenVisible() {
      if (document.visibilityState === 'visible') {
        void refreshNewOrderCount()
      }
    }

    function animateOrderBadge() {
      setBadgeAnimationId((current) => current + 1)
    }

    void refreshNewOrderCount()
    const interval = window.setInterval(refreshNewOrderCount, 30_000)
    window.addEventListener('focus', refreshNewOrderCount)
    document.addEventListener('visibilitychange', refreshWhenVisible)

    let disposed = false
    let ordersChannel: ReturnType<typeof supabase.channel> | null = null

    async function subscribeToOrders() {
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (session?.access_token) {
        await supabase.realtime.setAuth(session.access_token)
      }
      if (disposed) return

      ordersChannel = supabase
        .channel('admin-orders-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'orders' },
        (payload) => {
          const order = payload.new as LiveOrder
          if (order.status === 'pending') {
            setNewOrderCount((current) => current + 1)
            animateOrderBadge()
          }
          toast(
            `Nuevo pedido ${displayLiveOrderNumber(order)}`,
            'warning',
          )
          void refreshNewOrderCount()
          router.refresh()
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders' },
        (payload) => {
          const previousOrder = payload.old as LiveOrder
          const order = payload.new as LiveOrder
          const statusChanged =
            Boolean(order.status) && order.status !== previousOrder.status
          const paymentChanged =
            Boolean(order.payment_status) &&
            order.payment_status !== previousOrder.payment_status

          if (statusChanged) {
            const notification =
              orderStatusNotifications[order.status ?? ''] ??
              orderStatusNotifications.confirmed
            toast(
              `${displayLiveOrderNumber(order)}: ${notification.label}`,
              notification.variant,
            )
            animateOrderBadge()
          } else if (paymentChanged) {
            const paid = order.payment_status === 'paid'
            toast(
              `${displayLiveOrderNumber(order)}: ${
                paid ? 'Pago confirmado' : 'Pago pendiente'
              }`,
              paid ? 'success' : 'warning',
            )
          }

          if (statusChanged || paymentChanged) {
            void refreshNewOrderCount()
            router.refresh()
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'special_orders' },
        () => {
          toast('Nueva solicitud de producto a pedido', 'warning')
          router.refresh()
        },
      )
      .subscribe()
    }

    void subscribeToOrders()

    return () => {
      disposed = true
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshNewOrderCount)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      if (ordersChannel) void supabase.removeChannel(ordersChannel)
    }
  }, [pathname, router, toast])

  if (pathname === '/admin/login') return children

  async function signOut() {
    await createSupabaseBrowserClient().auth.signOut()
    router.replace('/admin/login')
    router.refresh()
  }

  return (
    <AdminFrame
      pathname={pathname}
      worksheetEnabled={worksheetEnabled}
      newOrderCount={newOrderCount}
      badgeAnimationId={badgeAnimationId}
      signOut={signOut}
    >
      {children}
    </AdminFrame>
  )
}
