# Entrega de la planilla integrada

La entrega incluye el buscador público y la planilla del dueño dentro de Productos.
El libro sigue usando el inventario y los pedidos existentes; no se importa la base
ni los productos de prueba locales. Las hojas mensuales se crean o importan por el
dueño y permanecen libres; no se copian automáticamente importes de meses anteriores.

## Preparación comprobada

- Respaldo privado de esquema, datos y roles, con metadatos de autenticación y Storage.
- Restauración en una base local nueva: 60 tablas y 4.162 registros comprobados.
- Copia adicional de los 79 archivos de los dos buckets, con huellas SHA-256.
- Ensayo de las migraciones 026–038 sobre esa copia: lectura de 395 productos y
  395 presentaciones como dueño autenticado.
- Aplicación transaccional de esas 13 migraciones al proyecto real, con registro
  en su historial. Comparación de los valores de las 25 tablas originales antes
  y después: sin diferencias. No se ejecutaron seeds, limpiezas ni reseteos remotos.
- 136 pruebas automáticas aprobadas; 8 pruebas opcionales omitidas. TypeScript,
  ESLint y compilación optimizada aprobados. Los ensayos mutantes son locales.

El respaldo queda fuera de Git y del despliegue. Es una copia previa a esta entrega,
no una política de respaldo periódico. No restaurarlo encima de ventas posteriores.

## Configuración del sitio

En `pet-shop-otto`, `OTTO_WORKSHEET_ENABLED=1` para producción y `0` para previews.
`OTTO_WORKSHEET_ORIGIN=https://pet-shop-otto.netlify.app`. Se conservan las claves
existentes de Supabase. No configurar variables de revisión/laboratorio en hosting.

Si hay un problema, desactivar la variable de planilla y volver al despliegue
anterior. Conservar las tablas y los movimientos nuevos; no revertir el esquema
ni reemplazar la base indiscriminadamente.

La aceptación de uso corresponde al cliente. La comprobación en el sitio publicado
debe limitarse a lectura, descarga, navegación y controles de acceso, salvo que se
acuerde expresamente una operación real de inventario o una venta.
