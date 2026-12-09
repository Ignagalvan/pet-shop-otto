# Revisión local de planilla

Ejecutar `pnpm dev:planilla` y abrir http://127.0.0.1:3120/revision-local.

Este espacio es un prototipo funcional aislado. No es la base de datos del cliente
ni sincroniza Microsoft 365. No desplegar todavía. No ejecutar migraciones ni
importaciones contra Supabase para esta revisión.

## Aislamiento

- Requiere desarrollo, `OTTO_LOCAL_PLANILLA=1` y ausencia de NETLIFY/VERCEL.
- Solo atiende conexiones loopback. Rechaza orígenes cruzados.
- En este modo, las otras rutas del sitio están bloqueadas y el layout no carga
  proveedores, sesiones ni configuración remota.
- El lanzador vacía credenciales heredadas de Supabase.
- Datos en `.local-planilla/state.json`, excluidos de Git; respaldo previo en
  `previous.json`. Escrituras completas mediante reemplazo atómico y bloqueo de
  archivo. No usar este almacenamiento de demostración como backend multiusuario
  de producción. Si queda un bloqueo tras un cierre inesperado, inspeccionar el
  estado y respaldo antes de retirarlo manualmente.

## Revisar con el dueño

1. Revisar Excel y confirmar importación. Los productos nuevos son borradores.
2. Corregir o confirmar cada fila marcada. No se guarda un lote parcialmente.
3. Para agrupar pesos, vincular filas a un producto existente o a otra fila nueva
   del mismo lote. No se agrupa por similitud del nombre.
4. Productos: editar datos, agregar presentaciones y elegir bolsa base del suelto.
5. Stock / venta: ingresar proveedor, registrar venta, abrir bolsa o ajustar saldo.
   Confirmar primero el conteo actual de suelto. X KILO histórico no permite
   deducir ese saldo.
6. Publicar en copia local solo con datos completos. Pedidos de prueba permite
   probar reservas, cancelaciones, reactivaciones y cobros explícitos.
7. Descargar Excel conserva códigos, costos, porcentajes y pesos. Al reimportar
   solo se actualizan precios de existentes; no se pisan stock, metadatos,
   publicación ni pedidos. Ausencias no borran registros.

## Decisiones y límites explícitos

- Bolsas/unidades enteras; suelto hasta precisión de 1 g.
- Recargo sobre costo, precio redondeado hacia arriba con el módulo existente.
- Suelto compartido por producto; cada bolsa cerrada mantiene su saldo propio.
- Stock mostrado es disponible: la mercadería reservada ya se descontó.
- Costos y precios de pedidos existentes se conservan. No hay cobros automáticos.
- Una cancelación no devuelve dinero. Una venta completada necesita un futuro
  movimiento específico de devolución, no se cancela como si no hubiera ocurrido.
- Estado central compartido entre vistas; revisión optimista evita escrituras
  viejas y operación única evita duplicados en reintentos. Se refresca cada 5 s.
- Historial anterior del Excel no se reconstruye como ventas reales. Solo STOCK
  Y PRECIO se importa. Los contadores locales comienzan desde la carga inicial.
- Foto por URL en revisión; no se usa el bucket del cliente.
- No incluye todavía integración productiva con las tablas de Supabase, login
  del dueño ni checkout real: eso se realizará solo tras aprobación de esta UI y
  de las reglas, con migraciones y pruebas en una base separada.

## Pruebas

`pnpm exec vitest run lib/planilla`, `pnpm lint`, `pnpm exec tsc --noEmit`.
Los tests nuevos son puros o usan Excel en memoria. El test de referencia local
solo lee el adjunto si existe; nunca modifica el original. El servidor local
permite pruebas HTTP contra archivos de demostración sin tocar producción.
