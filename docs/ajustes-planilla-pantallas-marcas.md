# Ajustes de planilla: pantalla chica, marcas y presentaciones

Implementados en `codex/worksheet-small-screen-brands`. Sin publicación ni migraciones nuevas.

- Vista automática/compacta/original y letra normal/grande. La vista compacta reduce la altura de los primeros siete renglones y del título sin ocultarlos. Las hojas siguen visibles y la grilla tiene su propio desplazamiento.
- En la planilla, la navegación lateral pasa a menú debajo de 1280 px para aprovechar el ancho. No se elimina la navegación.
- Un único menú Archivo del libro; las herramientas menos frecuentes de stock quedan en Más herramientas.
- Filtrar por marca y Cambiar / agregar marca. Elegir una existente o escribir otra la asigna al producto y sus presentaciones. No renombra la marca de los demás productos. La edición usa los metadatos más recientes y no modifica inventario ni precios.
- Las etiquetas completas de presentación respetan lo escrito. Para etiquetas cortas como Bolsa 1 kg, se muestra el producto sin el peso anterior importado en su nombre. No se cambian los nombres guardados de otros productos ni sus pesos.
- Después del alta se quitan filtros que podrían esconder la nueva presentación y se selecciona el alta.

## Verificación

- 139 pruebas aprobadas; 8 opcionales omitidas. TypeScript, lint, diff-check y compilación de producción aprobados.
- Pruebas PostgreSQL aisladas: creación de presentación, lectura posterior de etiqueta/peso, alta de marca y conservación del stock.
- Revisión de navegador con respuestas API controladas: 1024×600, 800×600, 819×480, 1280×720 y 1366×768; letra grande y normal; pestañas dentro de pantalla y sin desbordamiento horizontal de la página.
- Flujo visual: guardar marca, agregar Bolsa 1 kg, comprobar el nombre y recargar. Sin errores JavaScript.
- Docker estaba detenido: no se probó contra Supabase local activo. La base PostgreSQL aislada valida los RPC; la revisión visual usa fixtures, no datos de producción. La ruta temporal de revisión se retiró antes de compilar.
- Con letra grande y ancho muy reducido, se permite desplazamiento horizontal dentro de la tabla para no partir los importes ni achicar la letra.
