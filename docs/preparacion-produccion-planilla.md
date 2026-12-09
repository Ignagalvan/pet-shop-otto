# Planilla integrada: preparación de publicación

Estado: preparada y ensayada en local. No se desplegó ni se ejecutó SQL remoto.
La aceptación final y la publicación requieren autorización del responsable.

## Un solo inventario

- Planilla, fichas, tienda, Pedidos y Resumen usan las tablas originales.
- Nuevo producto guarda producto, primera presentación y stock inicial en una
  transacción. Agregar presentación usa el producto elegido. Los reintentos no
  duplican el alta. El producto nuevo queda en borrador; fotos, mascotas y
  publicación se completan en su ficha.
- Ingreso suma cerrado. Apertura resta bolsas y suma su peso al suelto. Venta
  local resta solo la modalidad vendida y crea un pedido entregado, pago pendiente.
- Cancelar un pedido repone su reserva. No se debe corregir stock para simular
  una venta o una apertura: usar los botones correspondientes.
- Resumen contabiliza ventas generadas, no dinero cobrado. El cobro se confirma
  por separado en Pedidos. Ventas locales no suman pedidos en curso porque ya se
  registran entregadas. No crean un cliente ficticio en la agenda.
- INGRESO en la grilla y exportación equivale a STOCK + VENTAS BOLSAS + X KILO.
  Es el saldo de referencia de la planilla, no un informe de compras al proveedor.
  Los movimientos conservan el historial real y las correcciones de inventario.
- Las hojas mensuales son libres y manuales: no se adivina dónde insertar una
  venta o un gasto. Sus fórmulas compatibles se calculan dentro de la app.
- Importar hojas no modifica inventario. Importar productos tiene revisión y
  conserva stock/publicación existentes. Exportar genera una copia XLSX del libro,
  no una segunda fuente de datos ni un respaldo completo de la base.

## Activación controlada

La interfaz y las tres API usan la misma condición de activación. Por defecto
está apagada fuera del laboratorio. En el hosting, solo después de migrar:

```text
OTTO_WORKSHEET_ENABLED=1
OTTO_WORKSHEET_ORIGIN=https://pet-shop-otto.netlify.app
```

Si se usa otro dominio, configurar su origen HTTPS exacto (sin ruta) y redirigir
los dominios alternativos al principal. La API rechaza otros hosts, origen ajeno,
escrituras sin Origin y sesiones sin permisos de staff. No se amplían roles.

En producción no configurar `OTTO_INTEGRATED_REVIEW`,
`NEXT_PUBLIC_OTTO_INTEGRATED_REVIEW`, `OTTO_LOCAL_PLANILLA` ni `OTTO_RELEASE_CHECK`.
No copiar credenciales, base ni datos de `.local-planilla`. Conservar las variables
reales de Supabase del sitio; no sustituirlas por las claves del laboratorio.
Las rutas de demo y WhatsApp de prueba responden 404 en producción.

## Secuencia de publicación (todavía no ejecutada)

1. Confirmar proyecto de Supabase y dominio de Netlify correctos. Obtener una
   copia recuperable de base y archivos, verificar su alcance y registrar fecha.
   El XLSX no reemplaza este respaldo. No usar el restaurador local sobre remoto.
2. Comparar el historial remoto con las migraciones disponibles. Revisar y aplicar
   únicamente las pendientes 026 a 038 en orden. No repetir las ya aplicadas.
   Este repositorio también contiene antiguos scripts de limpieza/publicación:
   no ejecutar indiscriminadamente todo el historial ni `db reset`/seed en remoto.
3. Mantener la función apagada durante el cambio de esquema. Las migraciones de
   esta entrega crean soporte de planilla; no importan productos de prueba ni
   reemplazan el catálogo del cliente. 036 y 037 deben aplicarse ambas antes de
   habilitar altas; 038 alinea el contador de ingreso de pantalla y XLSX.
4. Desplegar el código revisado y configurar origen/activación en ese entorno.
   Si se crea una vista previa, usar otra base aislada y su propio origen; nunca
   ejecutar los tests locales contra la base productiva.
5. Comprobar con la cuenta del dueño lectura, una descarga y acceso a las fichas,
   Pedidos, Resumen y tienda. Acordar cualquier prueba que altere datos reales.
   Revisar logs, fotos y tamaño real de los Excel en Netlify: el ensayo de Next
   local no comprueba los límites de transporte/tiempo del hosting.
6. Mostrar el flujo al cliente. No declarar aceptación ni publicación hasta
   completar estas verificaciones en el destino y obtener su conformidad.

Si aparece un problema: apagar `OTTO_WORKSHEET_ENABLED` y volver al despliegue
anterior de la app. No borrar tablas ni restaurar un respaldo encima de nuevas
ventas. Conservar los datos y revisar la causa antes de una reversión de esquema.

## Evidencia y reproducción local

```text
pnpm exec tsc --noEmit
pnpm lint
pnpm test
node scripts/release-check-local.mjs build
node scripts/release-check-local.mjs start
```

El ensayo compilado usa solo 127.0.0.1:3160 y Supabase 127.0.0.1:54321.
En otra terminal, PowerShell:

```powershell
$env:OTTO_RELEASE_LIVE='1'
pnpm exec vitest run lib/planilla/release-local.test.ts
```

La prueba valida HTTP real: 401 sin sesión, 403 ante origen ajeno, demos cerradas,
alta atómica sin duplicados, dos presentaciones, apertura, venta de bolsa y 250 g,
Resumen, pago pendiente, cancelación/restock y XLSX con fórmula/protección.
Los ejemplos se archivan a saldo cero; se retira solo la hoja temporal creada por
la prueba. El inventario previo debe permanecer idéntico.

Los ensayos de día de trabajo/autoguardado/protección se habilitan con
`OTTO_AUTOSAVE_LIVE=1` y `OTTO_PROTECTION_LIVE=1` usando el servidor local :3130.
Ejecutarlos sin paralelismo por archivo para no interferir en sus comparaciones.
También existen pruebas SQL aisladas de altas incompletas: un error revierte el
producto y su presentación, sin dejar un registro a medio crear.

Verificación de interfaz realizada: alta de «PRUEBA UI ENTREGA 0812», bolsa de
10 kg, costo $1.000, precio redondeado $1.400 y stock inicial de dos bolsas.
El alta persistió tras reiniciar los servicios. Se verificó el formulario de
segunda presentación y se archivó únicamente ese ejemplo con saldo cero.
La grilla identifica también el producto cuando la presentación se llama solo
«Bolsa 10 kg», sin cambiar el nombre del producto ni su presentación en la base.

Límites conservados: fórmulas compatibles, sin macros/gráficos/objetos; hojas de
hasta 1000 filas, 40 columnas y 15000 celdas guardadas. No sincroniza Microsoft 365.
