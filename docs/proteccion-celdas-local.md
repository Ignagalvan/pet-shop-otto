# Protección de celdas y movimientos — revisión local

Implementado únicamente en el entorno de desarrollo con Supabase loopback.
No se publicaron cambios ni se aplicaron migraciones remotas.

## Hojas libres

- Seleccionar una celda o escribir un rango, por ejemplo `B2:D8`; Mayús + clic
  también extiende la selección.
- Bloquear/desbloquear conserva texto, fórmulas, formatos y combinaciones.
- El bloqueo impide escritura, borrado y pegado sobre la celda. Un pegado que
  cruza una celda bloqueada se rechaza completo, sin aplicar la mitad.
- Las fórmulas bloqueadas siguen calculando a partir de sus dependencias.
- Los indicadores se guardan dentro del documento, participan en su revisión,
  historial, recuperación y duplicación. Se conservan como metadatos al exportar
  e importar XLSX; no equivalen a una contraseña de seguridad de Microsoft Excel.
- La protección es para evitar ediciones accidentales, no un permiso de usuario:
  quien puede administrar la planilla puede desbloquear sus celdas.

## Stock

- Protección por presentación y columna, no por la posición física de una fila.
  Filtrar o reordenar no traslada el bloqueo a otro producto.
- Protección permite marcar un rango desde la fila 10. La configuración se guarda
  en `worksheet_cell_protection`, con revisión y operaciones idempotentes.
- La edición manual por lotes valida los bloqueos también en PostgreSQL. Los
  botones de ingreso, apertura y corrección, y los pedidos originales, usan las
  operaciones del negocio y siguen actualizando el stock protegido.
- Un precio final bloqueado sigue recalculándose al editar un costo o recargo
  editable. Bloquear no congela resultados calculados.
- Valor stock y contadores siguen siendo resultados de inventario/movimientos;
  quitar su marca de protección no los convierte en un segundo saldo independiente.
- La migración 035 se aplicó exclusivamente a `supabase_db_otto-review-local`.

## Interfaz

- Archivo agrupa Importar/Exportar Excel; Hoja agrupa duplicar y renombrar.
- Los menús Archivo, Hoja y Ayuda se cierran con clic fuera, Escape o al elegir
  una acción, y abrir uno cierra el anterior. Archivo y Buscar comparten el estilo
  de los controles de la app; Buscar tiene limpieza explícita. Protección también
  cierra fuera de su área, preservando la selección de celdas en la grilla.
- Se quitaron los botones Deshacer/Rehacer: se usan Ctrl+Z/Ctrl+Y y no cancelan
  ventas ni aperturas. Con un modal abierto no alteran la planilla del fondo.
- Nueva hoja/mes, renombrar e importar usan ventanas centradas con cierre por
  clic afuera, Escape, X o Cancelar; durante una operación se evita el cierre.
- Registrar venta local permite seleccionar producto, bolsa completa o suelto
  en kilos/gramos, ver importe y saldos antes/después. Descuenta únicamente el
  inventario correspondiente y crea un pedido con cobro pendiente. Se registra
  un producto por vez; no confirma dinero recibido ni completa hojas mensuales.
- Abrir bolsa abre una lista con nombre, foto real si existe, presentación, peso,
  código buscable y stock. Sin foto se indica “Sin foto”, no se inventa una imagen.
- La apertura exige bolsas enteras disponibles y peso válido; muestra saldo cerrado
  y suelto antes/después. Habilitar una bolsa como base por kilo es una acción
  explícita, separada de abrir o sumar mercadería.
- Las correcciones de kilos exigen un motivo. No registran ventas ni cobros.

## Evidencia

- `cell-protection.test.ts`: rangos, combinaciones, pegado atómico, bloqueo y
  desbloqueo, y recálculo de fórmulas protegidas.
- `protection.integration.test.ts`: PostgreSQL aislado, escritura manual rechazada,
  costos editables con precios derivados protegidos, apertura, idempotencia y permisos.
- `OTTO_PROTECTION_LIVE=1 pnpm exec vitest run lib/planilla/protection-live.test.ts`:
  prueba autenticada por HTTP contra 3130/54321, con un producto sintético que se
  archiva con saldo cero. No modifica inventario preexistente.
  Comprueba ventas cerradas/sueltas, reintento sin duplicar, cobro pendiente y el
  incremento de ventas de hoy/semana/mes y pedidos en Resumen. El stock cerrado
  disminuye y no se agregan pedidos en curso porque la venta local está entregada.
- Navegador: hoja temporal con `A1 = B1*2`, bloqueo de A1, cambio de B1 a 4,
  resultado 8, recarga, bloqueo persistido y desbloqueo. Rango de stock B10:C11
  bloqueado/desbloqueado sin modificar sus valores. Buscador de apertura revisado.

Los botones y movimientos no insertan importes en celdas arbitrarias de las hojas
mensuales. La contabilidad libre sigue siendo manual; esto no incorpora una nueva
caja ni sincronización con Microsoft 365.
