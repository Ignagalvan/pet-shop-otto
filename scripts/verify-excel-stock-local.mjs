import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {randomUUID,createHash} from 'node:crypto'
import {createServerClient} from '@supabase/ssr'
import {createClient} from '@supabase/supabase-js'
const base='http://127.0.0.1:3130',container='supabase_db_otto-review-local'
const status=JSON.parse(execFileSync(process.execPath,['node_modules/supabase/dist/supabase.js','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}))
assert.equal(status.API_URL,'http://127.0.0.1:54321')
const sql=text=>execFileSync('docker',['exec','-i',container,'psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-At'],{input:text,encoding:'utf8'})
for(const migration of ['202611300031_worksheet_label.sql','202611300032_worksheet_sale_price.sql','202612010033_worksheet_atomic_edits.sql']){
const source=(await fs.readFile(`supabase/migrations/${migration}`,'utf8')).replaceAll('\r\n','\n'),hash=createHash('sha256').update(source).digest('hex')
const applied=sql(`select hash from local_setup.applied where file='${migration}'`).trim()
if(applied)assert.equal(applied,hash);else{sql(source);sql(`insert into local_setup.applied(file,hash)values('${migration}','${hash}')`)}
}
let cookies=[],state
const client=createServerClient(status.API_URL,status.ANON_KEY,{cookies:{getAll:()=>cookies,setAll:v=>{cookies=v}}})
assert.equal((await client.auth.signInWithPassword(JSON.parse(await fs.readFile('.local-planilla/integrated-credentials.json','utf8')))).error,null)
const headers={cookie:cookies.map(c=>`${c.name}=${c.value}`).join('; '),origin:base,'Content-Type':'application/json'}
async function read(){const r=await fetch(`${base}/api/admin/planilla`,{headers});assert.equal(r.status,200);state=await r.json();return state}
async function save(command){await read();const r=await fetch(`${base}/api/admin/planilla`,{method:'POST',headers,body:JSON.stringify({command,revision:state.revision,operationId:randomUUID()})});const d=await r.json();assert.equal(r.status,200,JSON.stringify(d));state=d;return d}
const fixturePath='.local-planilla/excel-stock-ui.json'
if(process.argv[2]==='setup'){
 const label=`PRUEBA EXCEL LOCAL ${randomUUID().slice(0,8)}`,sku=`UI-${randomUUID()}`
 const before=await read();await save({type:'product',data:{name:label,brand:'Pruebas locales',category:'Alimentos',description:'Ejemplo descartable de prueba local',image:''}})
 const productId=state.products.find(p=>p.name===label).id
 await save({type:'variant',productId,data:{label,sku,cost:10000,markup:35,kgMarkup:60,rounding:100,weightKg:10}})
 const variantId=state.variants.find(v=>v.sku===sku).id
 await save({type:'movement',variantId,kind:'incoming',quantity:3,reason:'Prueba de interfaz Excel'})
 await save({type:'loose_basis',productId,variantId})
 await save({type:'movement',variantId,kind:'adjust_loose',quantity:0,reason:'Saldo de prueba Excel'})
 await fs.writeFile(fixturePath,JSON.stringify({label,productId,variantId,before}))
 console.log(JSON.stringify({localOnly:true,label,stock:3,looseKg:0}))
}else{
 const fixture=JSON.parse(await fs.readFile(fixturePath,'utf8')), {productId,variantId}=fixture
 await read();assert.equal(state.products.find(p=>p.id===productId).archived,false)
 if(process.argv[2]==='prices'){
  await save({type:'variant_sale',variantId,mode:'bag',price:14550.5})
  await save({type:'variant_sale',variantId,mode:'loose',price:1455.25})
  assert.equal(state.variants.find(v=>v.id===variantId).actualPackagePrice,14550.5)
  assert.equal(state.variants.find(v=>v.id===variantId).actualKgPrice,1455.25)
  assert.equal(state.products.find(p=>p.id===productId).actualLoosePrice,1455.25)
  await save({type:'variant_label',variantId,label:fixture.label+' editado'})
  assert.equal(state.variants.find(v=>v.id===variantId).actualPackagePrice,14550.5)
  await save({type:'variant',id:variantId,productId,data:{...state.variants.find(v=>v.id===variantId),cost:12000}})
  assert.equal(state.variants.find(v=>v.id===variantId).actualPackagePrice,16200)
  assert.equal(state.products.find(p=>p.id===productId).actualLoosePrice,2000)
  console.log(JSON.stringify({result:'PASS',localOnly:true,manualBagPrice:true,manualKgPrice:true,decimalPricePreserved:true,renamePreservesPrice:true,costRecalculatesPrice:true}))
 }
 if(process.argv[2]==='finish'){
  const afterUi=state.variants.find(v=>v.id===variantId).stock===5
  assert.equal(state.variants.find(v=>v.id===variantId).stock,afterUi?5:4)
  assert.equal(state.products.find(p=>p.id===productId).looseKg,afterUi?9:8.5)
  const old=state.variants.find(v=>v.id===variantId)
  await save({type:'variant_label',variantId,label:fixture.label+' editado'})
  const renamed=state.variants.find(v=>v.id===variantId)
  for(const key of ['cost','actualPackagePrice','markup','kgMarkup','rounding','stock'])assert.equal(renamed[key],old[key],`Renombrar no cambia ${key}`)
  if(afterUi){await save({type:'order',variantId,mode:'bag',quantity:1,channel:'local'});await save({type:'order',variantId,mode:'loose',quantity:0.5,channel:'local'})}
  assert.equal(state.variants.find(v=>v.id===variantId).stock,4)
  assert.equal(state.products.find(p=>p.id===productId).looseKg,8.5)
  const latest=await client.from('orders').select('id,payment_status,order_items!inner(variant_id)').eq('order_items.variant_id',variantId);assert.equal(latest.error,null);assert.equal(latest.data.length,2);assert.ok(latest.data.every(o=>o.payment_status==='pending'))
  const expected=fixture.before
  for(const v of expected.variants)assert.deepEqual(state.variants.find(x=>x.id===v.id),v,'No cambia inventario ajeno a la prueba')
  for(const p of expected.products)assert.deepEqual(state.products.find(x=>x.id===p.id),p,'No cambia otro producto')
  console.log(JSON.stringify({localOnly:true,result:'PASS',inlineStock:true,bagOpening:true,incoming:true,looseCorrection:true,bagSale:true,looseSale:true,renamePreservesPrices:true,unrelatedInventoryUnchanged:true}))
 }
 await save({type:'movement',variantId,kind:'adjust_bag',quantity:0,reason:'Retiro de ejemplo local de prueba'})
 await save({type:'movement',variantId,kind:'adjust_loose',quantity:0,reason:'Retiro de ejemplo local de prueba'})
 await save({type:'archive',productId,archived:true})
 const admin=createClient(status.API_URL,status.SERVICE_ROLE_KEY,{auth:{persistSession:false}})
 const duplicate=await admin.from('admin_sheets').select('id,document').eq('name','GASTOS VENTAS DICIEMBRE 26 (2)').maybeSingle();assert.equal(duplicate.error,null)
 if(duplicate.data?.document.cells.A7?.value===2500){
  for(const table of ['admin_sheet_operations','admin_sheet_history'])assert.equal((await admin.from(table).delete().eq('sheet_id',duplicate.data.id)).error,null)
  assert.equal((await admin.from('admin_sheets').delete().eq('id',duplicate.data.id)).error,null)
  console.log('Se quitó solo la hoja duplicada creada para esta prueba; originales intactos.')
 }
 console.log('Ejemplo de stock archivado, con cantidades en cero; historial conservado.')
}
