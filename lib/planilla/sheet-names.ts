const reserved = 'stock y precio'
export function sheetNameKey(name: string) { return name.trim().toLocaleLowerCase('es') }
export function validSheetName(name: string) {
  const value = name.trim()
  return value.length > 0 && value.length <= 31 && !/[\[\]:*?/\\]/.test(value) && sheetNameKey(value) !== reserved
}
export function availableSheetName(requested: string, names: string[]) {
  const base = requested.trim().slice(0, 31) || 'Hoja'
  const used = new Set([reserved, ...names.map(sheetNameKey)])
  if (!used.has(sheetNameKey(base))) return base
  for (let index = 2; index < 10000; index++) {
    const suffix = ` (${index})`, candidate = base.slice(0, 31 - suffix.length) + suffix
    if (!used.has(sheetNameKey(candidate))) return candidate
  }
  throw Error('No se encontró un nombre disponible para la hoja.')
}
export function sheetSaveError(error: unknown) {
  const message = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String(error.message) : 'No se pudo guardar la hoja.'
  if (/admin_sheets_name_unique|duplicate key/.test(message)) return 'Ya existe una hoja con ese nombre. Elegí otro nombre o abrí la pestaña existente. No se perdió tu edición.'
  if (/cambió en otra ventana/.test(message)) return 'Esta hoja cambió en otra ventana. Tu edición se conserva: podés guardarla como otra hoja o volver a la versión guardada, sin sobrescribir cambios ajenos.'
  return message
}
