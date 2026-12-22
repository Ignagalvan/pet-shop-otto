import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { AdminFrame } from './admin-frame'

vi.stubGlobal('React', React)

it('arranca con la navegación compacta, accesible y con el contador de pedidos', () => {
  const html = renderToStaticMarkup(<AdminFrame pathname="/admin/productos" worksheetEnabled newOrderCount={3} badgeAnimationId={0} signOut={async () => {}}>
    <p>Panel del dueño</p>
  </AdminFrame>)
  expect(html).toContain('xl:grid-cols-[64px_minmax(0,1fr)]')
  expect(html).toContain('aria-label="Ampliar menú"')
  expect(html).toContain('title="Planilla" aria-current="page"')
  expect(html).toContain('class="sr-only">Planilla</span>')
  expect(html).toContain('class="sr-only">3 pedidos nuevos</span>')
  expect(html).toContain('aria-haspopup="dialog"')
  expect(html).not.toContain('href="/admin/importar"')
})

it('mantiene Importar Excel cuando el panel no usa la planilla integrada', () => {
  const html = renderToStaticMarkup(<AdminFrame pathname="/admin/importar" worksheetEnabled={false} newOrderCount={0} badgeAnimationId={0} signOut={async () => {}}>
    <p>Importación</p>
  </AdminFrame>)
  expect(html).toContain('href="/admin/importar"')
  expect(html).toContain('title="Importar Excel" aria-current="page"')
})
