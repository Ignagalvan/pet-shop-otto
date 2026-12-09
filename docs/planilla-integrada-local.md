# Planilla integrada al panel existente

Actualización: la preparación para activar esta planilla fuera del laboratorio,
las altas atómicas y el plan de publicación están en
[preparacion-produccion-planilla.md](preparacion-produccion-planilla.md).
Las menciones a «solo local» de este historial describen las revisiones anteriores;
la activación en hosting permanece apagada hasta configurar explícitamente la
función y su origen. No se ejecutó ninguna publicación ni migración remota.

Se reemplazó el enfoque de demo separada por `/admin/planilla`, dentro de
`AdminShell`. Usa las tablas existentes de productos, variantes, costos,
inventario, pedidos, movimientos e historial, con Supabase local en Docker.
La demo anterior queda fuera de este circuito y sus archivos JSON no se usan.

## Arranque

1. Abrir Docker Desktop.
2. Desde este worktree: `pnpm exec supabase start --network-id otto-review-loopback`.
3. `node scripts/secure-local-docker.mjs`: verifica y restringe los puertos
   publicados a 127.0.0.1. La CLI puede volver a publicarlos en todas las interfaces
   al recrear contenedores; comprobar este paso antes de cargar datos.
4. `node scripts/prepare-integrated-local.mjs` aplica exclusivamente migraciones
   locales revisadas y el seed de categorías. No usa `db push`, `link`, ni URL remota.
5. `pnpm dev:integrado`; abrir http://127.0.0.1:3130/admin/planilla.

Credenciales exclusivas para pruebas en `.local-planilla/integrated-credentials.json`
(archivo ignorado por Git). No son las credenciales del dueño en producción.

El proyecto Docker se llama `otto-review-local`. Datos en volúmenes de ese proyecto.
No ejecutar `supabase stop --no-backup` ni borrar volúmenes para detenerlo.
La configuración deshabilita la aplicación automática de migraciones y seeds:
el historial contiene scripts operativos de publicación/limpieza que el preparador
excluye. Los hashes de las migraciones aplicadas quedan en `local_setup.applied`.

## Seguridad y funcionamiento

- Solo se habilita en desarrollo con `OTTO_INTEGRATED_REVIEW=1` y URL de Supabase
  loopback:54321. Un URL remoto bloquea los requests antes del acceso a la base.
- Misma autenticación, sesión diaria y permisos del panel existente.
- Solo staff puede leer/guardar la planilla; no hay cliente service-role en la UI.
- Las funciones SQL validan importes, cantidades y permisos. Escritura atómica,
  revisión optimista global y operaciones idempotentes con comprobación de payload.
- Precios actuales se muestran sin recalcularlos al abrir. Al editar se aplica el
  cálculo automático con redondeo. Los pedidos conservan sus precios guardados.
- Stock cerrado y suelto viven en sus tablas originales. Abrir bolsas usa la RPC
  existente. Ventas locales crean pedidos completados con **pago pendiente**.
- El checkout público es el original; sus reservas/cancelaciones aparecen en la
  planilla al refrescar. No existe un segundo stock.
- Las fotos se suben por el editor original al bucket local.
- Excel revisado: nuevos borradores, stock inicial para altas y solo actualización
  de costos/precios para existentes. No pisa su stock ni publicación.
- El importador anterior redirige a Planilla en esta revisión y su API antigua
  rechaza aplicaciones, evitando dos caminos con distinta política de stock.
- WhatsApp abre una vista previa local del mensaje; no contacta al cliente.

## Verificación

`node scripts/verify-integrated-local.mjs` prueba login real local, navegación del
panel, tablas compartidas, edición de precios, apertura, reintentos, venta local,
pago pendiente, editor existente, foto en bucket, publicación, página pública,
checkout original y cancelación con restitución de stock. Los ejemplos sintéticos
quedan archivados en esta base de prueba, nunca en producción.

`node scripts/import-reference-local.mjs RUTA_AL_EXCEL` carga la referencia solo si
no hay productos activos, pasando por la revisión/API integrada. No se modifica el
archivo fuente. No importa la demo JSON anterior.

No desplegar todavía: primero revisar con el dueño esta implementación local y
aprobar la migración y el flujo de importación antes de habilitarlo en producción.

## Libro y hojas mensuales (30/11/2026, solo local)

Edición automática (01/12/2026): la grilla de stock usa un valor compartido para
mostrar y abrir cada celda; evita abrir con cero un precio por kilo visible.
Los recargos monetarios E/G se editan en pesos, como se muestran, y se convierten
a porcentaje sobre costo. Clic, Enter, Tab, salir de la celda o una pausa de un
segundo confirman la edición sin botón Guardar. Los comandos se encolan: se puede
editar otra celda mientras se guarda la anterior. Los errores retienen la edición,
con reintento; nunca se informa Guardado antes de la respuesta del servidor.

Ctrl+Z/Ctrl+Y y los botones de la app deshacen/rehacen ediciones de la sesión.
El guardado no borra el historial. La migración local 033 agrega lotes atómicos
para restaurar juntos costo, recargos y precios manuales. El historial de celdas
no cancela pedidos, aperturas ni movimientos externos: si cambió el saldo después
de una venta, Deshacer no sobrescribe ese stock. Los reintentos usan la misma
operación para no duplicar cambios. Las hojas mensuales también se guardan en
serie, conservando ediciones hechas durante la petición y al cambiar de pestaña.

Importar Excel tiene dos opciones explícitas: traer hojas editables (sin tocar
inventario) o revisar productos para el inventario con el formato OTTO. Las hojas
pueden tener cualquier nombre; no se asume que un archivo distinto coincide con
los productos. No es un adaptador universal: sin gráficos/macros, hasta 1000 filas,
40 columnas y 15000 celdas por hoja; se rechaza el exceso en lugar de recortarlo.
Referencias entre hojas requieren sus nombres originales. Los archivos importados
se agregan como copias, nunca reemplazan el libro ni sincronizan Microsoft 365.

Vista del 01/12/2026: Planilla aparece en la navegación del panel y abre dentro
del espacio de la página, sin cubrir el menú lateral. Pantalla completa es
opcional; Volver a vista normal (o Escape) restaura el tamaño integrado sin
desmontar la grilla ni cambiar hoja, borrador o estado de guardado. Solo la grilla
se desplaza y las pestañas quedan visibles en los dos tamaños.

Actualización de uso: ventana maximizada, desplazamiento dentro de la grilla y
pestañas siempre visibles. Crear una hoja con un nombre existente genera (2),
(3), etc.; renombrar a un nombre ocupado explica el problema sin error técnico.
Stock se puede corregir con doble clic en su celda. Nombre de fila y precio final
por bolsa/kilo también son editables. El costo y los recargos recalculan la venta;
un precio final manual se conserva hasta otro cambio de costo/recargo/peso.
Renombrar no recalcula precios. Ingreso de mercadería, apertura de bolsas y ajuste
de kilos están en una barra común, sin columna de acciones. Esos movimientos usan
los mismos saldos que los pedidos de la app, no una copia separada.
Las migraciones 031/032 se aplicaron solo al contenedor local. Los ejemplos de
prueba de stock fueron archivados con saldo cero, conservando su historial; se
quitó exclusivamente la hoja duplicada sintética usada para verificar el nombre.

La vista actual presenta pestañas STOCK Y PRECIO y hojas mensuales. Nueva hoja /
mes crea una plantilla sin importes anteriores o una hoja en blanco. Duplicar
incluye los datos de la hoja de origen, por lo que no equivale a crear un mes vacío.
Las hojas mensuales permiten editar texto, números y fórmulas, pegar rangos,
cambiar colores y formato, agregar filas/columnas y guardar en Supabase local.
Traer hojas de un Excel muestra una revisión antes de agregar cada hoja; no
reemplaza las existentes. La referencia de octubre se importó solo en local.

Las hojas mensuales son registros manuales: no cobran, no actualizan pedidos,
no modifican inventario ni se sincronizan con Microsoft 365. STOCK Y PRECIO
mantiene validación y movimientos controlados; no admite sobrescribir el stock
como texto libre. Las notas de la sección siguiente describen versiones previas;
la vista de referencia actual conserva las doce columnas originales, sin Acciones.

Se conservan celdas, fórmulas compatibles, estilos y combinaciones; no gráficos,
macros ni objetos. Las fórmulas inválidas muestran errores, no ceros inventados.
No es una implementación completa de Microsoft Excel. Límite: 1000 filas,
40 columnas y 15000 celdas guardadas por hoja. Guardar usa revisión optimista,
idempotencia e historial de la versión anterior. No hay borrado de hojas en la UI.
Las migraciones 029 y 030 y el verificador verify-monthly-local.mjs se probaron
únicamente contra otto-review-local (127.0.0.1:54321).

## Productos unificado (revisión local)

### Cierre de revisión — 1 de diciembre de 2026

Esta sección actualiza las descripciones de versiones anteriores que siguen abajo.

- Edición por celda con autoguardado; no exige confirmar cada fila. Ctrl+Z y
  Ctrl+Y mantienen las últimas 50 operaciones de la sesión. No deshacen una
  venta o una modificación ajena posterior.
- Migración 034: recargos con diez decimales de porcentaje para conservar el
  importe en pesos a centavos. El precio de venta sigue redondeando hacia arriba.
  Aplicada exclusivamente a `supabase_db_otto-review-local`, no a producción.
- “Descargar libro completo” reúne stock, hojas mensuales y notas. El archivo
  conserva los códigos de inventario. Si cambian datos durante la generación,
  se pide repetir la descarga. Es una exportación, no un respaldo completo de
  pedidos, pagos ni historial de la base de datos.
- Los pendientes y los borradores de celdas se copian al almacenamiento local
  del navegador, separados por cuenta. Al entrar nuevamente se ofrece recuperar
  una copia: hojas como pestañas nuevas; stock con las validaciones de conflicto
  y el mismo identificador de operación para no duplicar movimientos.
- En un conflicto mensual puede reintentarse, conservar como otra hoja,
  descargar el contenido pendiente en JSON o volver a la versión guardada.
  No se fuerza una sobreescritura con una revisión vieja. El JSON es una copia
  técnica de emergencia, no un Excel ni un archivo de importación de productos.
- Las copias del navegador no reemplazan un respaldo: se pierden si se borran
  los datos del sitio. Si el navegador no permite guardarlas, la app avisa.
- Importación: vista previa con diagnóstico de fórmulas. Se conservan fórmulas
  con errores para corregirlas; nunca se sustituyen silenciosamente por cero.
  Sigue sin ejecutar macros, gráficos, objetos ni fórmulas externas. No equivale
  a todo Microsoft Excel ni sincroniza Microsoft 365. Límites: 1000 filas,
  40 columnas, 15000 celdas por hoja, archivo XLSX de hasta 10 MB.
- La navegación del panel permanece visible en modo normal, con pantalla
  completa opcional. El desplazamiento principal es interno a la planilla.
- El bloqueo de producción continúa activo. No se publicó ni se habilitó
  ninguna migración remota. La autorización de publicación queda al usuario.

- La entrada principal es `/admin/productos`; `/admin/planilla` e Importar redirigen
  allí. No hay dos secciones de inventario en el menú.
- Costo, recargo, peso y redondeo se editan tocando las celdas correspondientes.
  Venta y valoración son calculadas, nunca texto libre. Tab navega entre campos;
  Enter guarda desde un campo numérico y Escape descarta. Se confirma por fila.
- Una sola fila en edición a la vez. Se bloquean otras acciones y enlaces del
  panel mientras hay un borrador; la recarga/cierre muestra el aviso del navegador.
  El historial Atrás/Adelante del navegador no tiene un bloqueo personalizado.
- Los precios guardados conservan el control de revisión/idempotencia del API.
  Stock no se sobrescribe como celda: exige un movimiento con cantidad y motivo.
- El nombre del producto abre su ficha original (foto, descripción, mascotas y
  publicación). La vista secundaria `?vista=fichas` mantiene selección/publicación
  masiva y conserva esa vista al paginar o filtrar.
- Las altas sin presentación se muestran en Productos por completar. En Más se
  puede elegir la bolsa base del suelto; no abre ni suma stock por sí sola.
- La vista resumida deja redondeo visible; Todas las columnas conserva el orden
  del Excel, con encabezados, producto y acciones fijos. No sincroniza Microsoft 365.
