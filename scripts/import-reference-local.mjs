import fs from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { createServerClient } from '@supabase/ssr'
import { randomUUID } from 'node:crypto'
const file = process.argv[2]
if (!file?.endsWith('.xlsx')) throw new Error('Indicá la ruta al Excel de referencia')
const status = JSON.parse(execFileSync(process.execPath,['node_modules/supabase/dist/supabase.js','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}))
if (status.API_URL!=='http://127.0.0.1:54321') throw new Error('Solo Supabase local')
let cookies=[]
const client=createServerClient(status.API_URL,status.ANON_KEY,{cookies:{getAll:()=>cookies,setAll:values=>{cookies=values}}})
const login=await client.auth.signInWithPassword(JSON.parse(await fs.readFile('.local-planilla/integrated-credentials.json','utf8')))
if(login.error) throw login.error
const cookie=cookies.map(c=>`${c.name}=${c.value}`).join('; '),api='http://127.0.0.1:3130/api/admin/planilla'
const old=await(await fetch(api,{headers:{cookie}})).json()
if(!old.products || old.products.some(p=>!p.archived)) throw new Error('La base local ya tiene productos activos. Usá la revisión manual.')
const form=new FormData();form.set('file',new File([await fs.readFile(file)],'OTTO.xlsx'))
const previewResponse=await fetch(api,{method:'POST',headers:{cookie},body:form}),preview=await previewResponse.json()
if(!previewResponse.ok)throw new Error(preview.error)
const r=await fetch(api,{method:'POST',headers:{cookie,origin:'http://127.0.0.1:3130','Content-Type':'application/json'},body:JSON.stringify({type:'import',digest:preview.digest,rows:preview.rows,revision:preview.revision,operationId:randomUUID()})}),data=await r.json()
if(!r.ok)throw new Error(data.error)
console.log(JSON.stringify({products:data.products.filter(p=>!p.archived).length,variants:data.variants.length,published:data.products.filter(p=>p.published).length,result:'Referencia cargada solo en base local'}))
