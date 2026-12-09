import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {createServerClient} from '@supabase/ssr'
import {createClient} from '@supabase/supabase-js'
import {randomUUID,createHash} from 'node:crypto'
const base='http://127.0.0.1:3130'
const status=JSON.parse(execFileSync(process.execPath,['node_modules/supabase/dist/supabase.js','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}))
assert.equal(status.API_URL,'http://127.0.0.1:54321')
for(const migration of ['202611300029_monthly_sheets.sql','202611300030_monthly_service_privileges.sql']){
 const source=(await fs.readFile(`supabase/migrations/${migration}`,'utf8')).replaceAll('\r\n','\n'),hash=createHash('sha256').update(source).digest('hex')
 execFileSync('docker',['exec','supabase_db_otto-review-local','psql','-U','postgres','-d','postgres','-c',`insert into local_setup.applied(file,hash) values('${migration}','${hash}') on conflict(file) do nothing`],{stdio:'ignore'})
}
let cookies=[]
const client=createServerClient(status.API_URL,status.ANON_KEY,{cookies:{getAll:()=>cookies,setAll:v=>{cookies=v}}})
const login=await client.auth.signInWithPassword(JSON.parse(await fs.readFile('.local-planilla/integrated-credentials.json','utf8')));assert.equal(login.error,null)
const cookie=cookies.map(c=>c.name+'='+c.value).join('; ')
const headers={cookie,origin:base,'Content-Type':'application/json'}
async function snapshot(){return (await fetch(`${base}/api/admin/planilla`,{headers:{cookie}})).json()}
async function post(payload,expected=200){const r=await fetch(`${base}/api/admin/hojas`,{method:'POST',headers,body:JSON.stringify(payload)});const d=await r.json();assert.equal(r.status,expected,JSON.stringify(d));return d}
const before=await snapshot()
assert.equal((await fetch(`${base}/api/admin/hojas`)).status,401)
const id=randomUUID(),doc={version:1,rows:150,cols:12,cells:{A1:{value:10},A2:{value:20},A3:{value:'=SUM(A1:A2)'},B1:{value:'texto',style:{fill:'#f2ceef',color:'#000000'}}},widths:[125,110],merges:[]}
let sheet=await post({id,name:`PRUEBA ${id.slice(0,8)}`,document:doc,revision:0,operationId:randomUUID()})
assert.equal(sheet.revision,1)
const operationId=randomUUID(),changed={...sheet.document,cells:{...sheet.document.cells,A1:{value:100}}}
const payload={id,name:sheet.name,document:changed,revision:1,operationId}
sheet=await post(payload);assert.equal(sheet.revision,2)
assert.equal((await post(payload)).revision,2)
await post({...payload,document:doc},400)
await post({...payload,operationId:randomUUID()},409)
const duplicate = await post({...payload,id:randomUUID(),revision:0,operationId:randomUUID()},409)
assert.match(duplicate.error,/Ya existe una hoja/)
assert.doesNotMatch(duplicate.error,/duplicate key|admin_sheets_name_unique/)
const reread=await fetch(`${base}/api/admin/hojas`,{headers:{cookie}});assert.equal(reread.status,200);assert.equal((await reread.json()).sheets.find(s=>s.id===id).document.cells.A1.value,100)
const history=await client.from('admin_sheet_history').select('revision,document').eq('sheet_id',id);assert.equal(history.error,null);assert.equal(history.data.length,1);assert.equal(history.data[0].document.cells.A1.value,10)
const exported=await fetch(`${base}/api/admin/hojas?export=1`,{headers:{cookie}});assert.equal(exported.status,200);assert.ok((await exported.arrayBuffer()).byteLength>1000)
assert.deepEqual(await snapshot(),before,'Las hojas mensuales no deben cambiar catálogo, inventario, pedidos o pagos')
const admin=createClient(status.API_URL,status.SERVICE_ROLE_KEY,{auth:{persistSession:false}})
for(const table of ['admin_sheet_operations','admin_sheet_history']){const result=await admin.from(table).delete().eq('sheet_id',id);assert.equal(result.error,null)}
const cleanup=await admin.from('admin_sheets').delete().eq('id',id);assert.equal(cleanup.error,null)
if(process.argv[2]){
 const form=new FormData();form.set('file',new File([await fs.readFile(process.argv[2])],'OTTO.xlsx'))
 const r=await fetch(`${base}/api/admin/hojas`,{method:'POST',headers:{cookie,origin:base},body:form}),preview=await r.json();assert.equal(r.status,200,JSON.stringify(preview))
 const reference=preview.sheets.find(s=>s.name==='GASTOS VENTAS OCTUBRE 26');assert.ok(reference)
 await fs.writeFile('.local-planilla/monthly-reference-preview.json',JSON.stringify(reference))
 const existing=await admin.from('admin_sheets').select('id').eq('name',reference.name).maybeSingle();assert.equal(existing.error,null)
 if(!existing.data)await post({id:randomUUID(),name:reference.name,document:reference.document,revision:0,operationId:randomUUID()})
 console.log(JSON.stringify({referenceSheetsFound:preview.sheets.length,octoberReferenceLoaded:true}))
}
console.log(JSON.stringify({result:'PASS',localOnly:true,authenticated:true,saveAndReload:true,idempotent:true,staleChangesRejected:true,duplicateNameRejected:true,history:true,excelExport:true,catalogOrdersPaymentsUnchanged:true,syntheticSheetRemoved:true}))
