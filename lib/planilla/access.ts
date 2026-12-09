import {assertWorksheetRequest,WorksheetAccessError} from './feature'
import {createSupabaseServerClient} from '@/lib/supabase/server'
import {isStaffRole} from '@/lib/admin-access'

export async function worksheetAccess(request:Request){
 assertWorksheetRequest(request)
 const client=await createSupabaseServerClient(),{data,error}=await client.auth.getUser()
 if(error||!data.user)throw new WorksheetAccessError('Iniciá sesión en el panel',401)
 const profile=await client.from('profiles').select('role').eq('id',data.user.id).single()
 if(profile.error||!isStaffRole(profile.data?.role))throw new WorksheetAccessError('No tenés permiso',403)
 return client
}
export function worksheetErrorStatus(error:unknown){
 if(error instanceof WorksheetAccessError)return error.status
 const message=error instanceof Error?error.message:typeof error==='object'&&error&&'message'in error?String(error.message):''
 return /cambiaron|cambió|otra ventana|Ya existe una hoja/.test(message)?409:400
}
