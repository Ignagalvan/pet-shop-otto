# Respaldo y ensayo de restauración local

Este procedimiento no acepta URL, proyecto remoto, contenedor arbitrario ni
destino de restauración. Solo trabaja con `otto-review-local` en Docker,
con puertos publicados exclusivamente en 127.0.0.1. No usarlo como procedimiento
de producción sin una revisión específica de ese entorno y autorización.

## Crear y comprobar

Cerrar ediciones y pruebas que estén escribiendo datos. Ejecutar desde este worktree:

```powershell
node scripts/backup-local.mjs
```

La carpeta fechada se crea dentro de `.local-planilla/backups/` (ignorada por Git).
Contiene:

- `database.dump`: estructura, propietarios, permisos y datos de `public`, `auth`,
  `storage` y `local_setup`; incluye productos, stock, costos, hojas, pedidos,
  pagos, clientes, movimientos e historial presentes en estas tablas.
- `storage.tar`: archivos del volumen de Storage, incluidas las imágenes.
- `manifest.json`: procedencia, fecha, checksums SHA-256, conteos y huellas de datos.
- `verification.json`: se escribe **solo después** de una restauración comprobada.

El ensayo restaura en una base nueva con nombre aleatorio `otto_restore_…`,
compara las 64 tablas incluidas y todos los archivos por contenido. También
comprueba que el dueño pueda leer el catálogo con el rol autenticado y que un
usuario sin permisos sea rechazado. Finalmente elimina únicamente esa base
temporal y su carpeta temporal de archivos; nunca reemplaza `postgres` ni el
bucket de trabajo.

Para repetir el ensayo sobre una copia ya creada:

```powershell
node scripts/backup-local.mjs verify 'RUTA_ABSOLUTA_DE_LA_CARPETA_FECHADA'
```

Solo se aceptan carpetas inmediatamente dentro de `.local-planilla/backups`.
Los checksums se verifican antes de restaurar. Si los datos o archivos cambian
durante la creación, el procedimiento falla y hay que repetirlo sin escrituras.
No interpretar una carpeta sin `verification.json` como copia verificada.

## Privacidad y alcance

El respaldo contiene datos privados y hashes de autenticación. No subirlo al
repositorio, no publicarlo ni enviarlo como una plantilla Excel. Restringir el
acceso y guardar una copia externa cifrada al definir el respaldo de producción.

No incluye secretos del entorno, claves externas, configuración de Microsoft 365,
configuración de infraestructura ni el código del proyecto. Es un respaldo de
los datos del negocio local y archivos, no una imagen completa del servidor.
Este ensayo usa los mismos roles y extensiones del clúster local; no certifica
por sí solo una migración a otra versión de PostgreSQL o un nuevo proveedor.

“Descargar libro completo” exporta Excel. Las copias de recuperación del navegador
protegen ediciones pendientes. Ninguno sustituye este respaldo de base e imágenes.
