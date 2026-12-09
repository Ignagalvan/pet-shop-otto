import {integratedReviewEnabled} from './integrated-guard'

export function worksheetOrigin(){
 try{
  const url=new URL(process.env.OTTO_WORKSHEET_ORIGIN??'')
  if(url.username||url.password||url.search||url.hash||url.pathname!=='/')return null
  if(url.protocol!=='https:'&&!(url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)))return null
  return url.origin
 }catch{return null}
}
/** Opt-in only. The local-review isolation cannot be overridden by this flag. */
export function worksheetEnabled(){
 if(process.env.OTTO_INTEGRATED_REVIEW==='1')return integratedReviewEnabled()
 if(process.env.OTTO_LOCAL_PLANILLA==='1'||process.env.NEXT_PUBLIC_OTTO_INTEGRATED_REVIEW==='1')return false
 return process.env.OTTO_WORKSHEET_ENABLED==='1'&&!!worksheetOrigin()
}
export class WorksheetAccessError extends Error{constructor(message:string,public status:number){super(message)}}
export function assertWorksheetRequest(request:Request){
 if(!worksheetEnabled())throw new WorksheetAccessError('La planilla no está habilitada en este entorno.',404)
 const url=new URL(request.url),host=request.headers.get('host')??url.host
 const review=integratedReviewEnabled(),allowed=review?`${url.protocol}//${host}`:worksheetOrigin()!
 let target:URL
 try{target=new URL(allowed)}catch{throw new WorksheetAccessError('Origen no autorizado',403)}
 if(host.toLowerCase()!==target.host.toLowerCase()||review&&!['127.0.0.1','localhost','[::1]'].includes(target.hostname))throw new WorksheetAccessError('Origen no autorizado',403)
 const origin=request.headers.get('origin'),read=['GET','HEAD'].includes(request.method)
 if(request.headers.get('sec-fetch-site')==='cross-site'||origin&&origin!==target.origin||!read&&!origin)throw new WorksheetAccessError('Origen no autorizado',403)
}
