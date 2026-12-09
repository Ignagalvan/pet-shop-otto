export function saveError(error:unknown){
 const message=error instanceof Error?error.message:String(error)
 return /failed to fetch|networkerror|network request failed|load failed/i.test(message)?'Sin conexión con la app. Tus cambios siguen pendientes; recuperá la conexión y tocá Reintentar guardado.':message||'No se pudo guardar. Tus cambios siguen pendientes.'
}
