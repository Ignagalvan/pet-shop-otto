# Revisión local de preentrega — 1 de diciembre de 2026

Alcance: primeros cuatro pasos acordados. No se hizo la aceptación con el cliente,
no hubo despliegue, no se modificó Supabase remoto y no se enviaron mensajes.

## 1. Día de trabajo

Prueba reproducible: `lib/planilla/day-local.test.ts`, habilitada con
`OTTO_AUTOSAVE_LIVE=1`, exclusivamente contra 127.0.0.1:54321 y la app en :3130.

Se probaron dos presentaciones (5 y 10 kg), entrada de proveedor, apertura de
dos bolsas, venta de bolsas, venta de 250 g y 1,75 kg, reposición, reserva del
checkout público y cancelación. Se rechazaron venta de kilos y apertura de bolsas
por encima del saldo. El cierre quedó en 4 bolsas de 10 kg, 1 de 5 kg y 18 kg
sueltos; ventas locales $25.100. Todos los pagos siguieron pendientes.

Se registraron manualmente ventas y gastos en una hoja de prueba: ventas $25.100,
gastos $600, renta calculada $6.059. Se guardó/reabrió y se verificaron los totales.
Crear el siguiente mes no arrastró importes. Las hojas financieras son manuales:
las ventas no se insertan automáticamente en celdas arbitrarias de gastos.

Se comprobó que no cambió el inventario preexistente. Los productos sintéticos
fueron despublicados y archivados con stock cero; las hojas temporales y sus
entradas de prueba fueron retiradas. Se conservó el historial de movimientos.

## 2. Archivo del cliente

Prueba: `lib/planilla/reference-audit.test.ts`, sobre la copia original adjunta,
sin guardarla ni modificarla. Informe detallado privado en
`.local-planilla/review/excel-audit.json`.

- 35 hojas y 2.986 fórmulas conservadas.
- 2.816 resultados cacheados no volátiles comparables: sin diferencias inesperadas
  (tolerancia monetaria de 0,011 para diferencias de punto flotante).
- 1 fórmula `TODAY()` cambia de fecha correctamente respecto del día en que se
  guardó el archivo. No es un error de migración.
- 3 fórmulas del calendario de febrero sin resultado cacheado se calcularon como
  vacío: corresponden a los días inexistentes 29, 30 y 31 de febrero de 2027.
- 166 errores ya venían en el original: 165 `#DIV/0!` y 1 `#REF!`. Se conservan
  identificados, no se transforman silenciosamente en ceros.

De los errores, 163 están en STOCK Y PRECIO (principalmente precio por kilo sin
peso válido). El `#REF!` es I74: `+(C74+#REF!)/H74`, una referencia que ya estaba
rota. Los otros tres son F73 de los meses diciembre 2026, enero 2027 y febrero
2027: `F72/E4` con ventas cero. Decidir sus datos o sustituir fórmulas originales
requiere confirmar el significado con el dueño; no se inventaron precios.

Siguen fuera de alcance de la planilla web macros, gráficos, objetos y funciones
externas. La importación avisa estas limitaciones. Este análisis no equivale a
una inspección visual de todos los gráficos de Excel ni a Excel completo.

## 3. Respaldo y restauración

Se implementó y ejecutó `scripts/backup-local.mjs`. La copia incluye tablas del
negocio, autenticación, permisos y archivos del Storage local. Restauración en
base y carpeta nuevas: comparación por conteo y huellas; comprobación del acceso
autenticado y rechazo a usuarios sin permiso. El procedimiento y límites están
en `docs/respaldo-local.md`. No se reemplazó la base de trabajo.

Los conteos exactos de la copia final están en su `verification.json`. Son datos
del entorno local; este ensayo no crea todavía una política de respaldo remoto
de producción ni una copia externa cifrada.

## 4. Pantallas y conexión

Pruebas en navegador de escritorio y viewport de celular de 390 × 844. No es
una prueba física en el teléfono del cliente ni una validación de Safari iOS.

- Panel de dueño: navegación, herramientas, desplazamiento interno y pestañas
  visibles; sin desborde horizontal de la página. La grilla tiene su propio scroll.
- Tienda: bolsas de 5/10 kg y suelto; 250 g a $1.600/kg da $400. Carrito con bolsa
  de $13.500 y suelto de $400: subtotal $13.900, líneas separadas y compra visible.
- Se corrigió una inconsistencia: las características mostraban siempre el peso
  de la primera bolsa. Ahora presentación, peso y modalidad acompañan la elegida.
- Corte de red real del tab: guardado mensual y de stock fallaron sin perder el
  pendiente; mensaje en español con reintento, sin afirmar que estaba guardado.
- Reapertura en otra ventana detectó los pendientes; recuperación mensual creó
  una copia. Reconectar y reintentar conservó el valor. El movimiento de stock
  recuperado y luego reintentado desde la ventana original no se duplicó.
- Recarga después del guardado mantuvo el contenido de la celda. Se restableció
  la conectividad y se quitaron los tamaños de pantalla simulados al terminar.

Verificación final de código: TypeScript, ESLint y 124 pruebas aprobadas en
34 archivos; otras 2 pruebas opcionales quedaron omitidas, no se cuentan como
ejecutadas. Los tests locales con reloj global se ejecutaron sin paralelismo.

## Paso pendiente deliberado

La aceptación con el cliente se hará después. Producción continúa bloqueada para
esta planilla y no se publica sin autorización explícita del usuario.
