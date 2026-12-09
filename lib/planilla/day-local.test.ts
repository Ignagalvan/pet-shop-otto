import {it,expect} from 'vitest'
import fs from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {createServerClient} from '@supabase/ssr'
import {createClient} from '@supabase/supabase-js'
import {monthTemplate,type MonthlySheet} from './monthly'
import {calculator} from './formulas'
import type {SheetState,SheetCommand} from './model'

it.runIf(process.env.OTTO_AUTOSAVE_LIVE==='1')('simula proveedor, dos presentaciones, bolsa abierta, ventas locales, reserva web, cancelación y cierre mensual',async()=>{
 const base='http://127.0.0.1:3130',status=JSON.parse(execFileSync(process.execPath,['node_modules/supabase/dist/supabase.js','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}));expect(status.API_URL).toBe('http://127.0.0.1:54321')
 let cookies:{name:string;value:string}[]=[]
 const client=createServerClient(status.API_URL,status.ANON_KEY,{cookies:{getAll:()=>cookies,setAll:c=>{cookies=c}}})
 expect((await client.auth.signInWithPassword(JSON.parse(await fs.readFile('.local-planilla/integrated-credentials.json','utf8')))).error).toBeNull()
 const headers={cookie:cookies.map(c=>`${c.name}=${c.value}`).join('; '),origin:base,'Content-Type':'application/json'}
 const load=async()=>{const r=await fetch(base+'/api/admin/planilla',{headers});expect(r.status).toBe(200);return await r.json() as SheetState}
 const command=async(c:SheetCommand,id=randomUUID(),expected=200)=>{const r=await fetch(base+'/api/admin/planilla',{method:'POST',headers,body:JSON.stringify({command:c,revision:(await load()).revision,operationId:id})});expect(r.status,await r.text()).toBe(expected);return id}
 const productId=randomUUID(),v10=randomUUID(),v5=randomUUID(),sheetId=randomUUID(),orders:string[]=[]
 const admin=createClient(status.API_URL,status.SERVICE_ROLE_KEY,{auth:{persistSession:false}})
 let created=false,sheetCreated=false
 const before=await load()
 try{
  await command({type:'product',data:{name:`PRUEBA DIA ${productId}`,brand:'Pruebas locales',category:'Alimentos',description:'Día sintético local',image:''}},productId);created=true
  for(const [id,weightKg,cost,markup]of [[v10,10,10000,35],[v5,5,6000,40]] as const)await command({type:'variant',productId,data:{sku:`DAY-${id}`,label:`Bolsa ${weightKg} kg`,weightKg,cost,markup,kgMarkup:60,rounding:100}},id)
  await command({type:'movement',variantId:v10,kind:'incoming',quantity:5,reason:'Entrega proveedor'})
  await command({type:'movement',variantId:v5,kind:'incoming',quantity:2,reason:'Entrega proveedor'})
  await command({type:'loose_basis',productId,variantId:v10})
  await command({type:'movement',variantId:v10,kind:'open',quantity:2,reason:'Abrir para fraccionar'})
  let state=await load();expect(state.variants.find(v=>v.id===v10)!.stock).toBe(3);expect(state.products.find(p=>p.id===productId)!.looseKg).toBe(20)
  for(const [variantId,mode,quantity]of [[v10,'bag',1],[v5,'bag',1],[v10,'loose',0.25],[v10,'loose',1.75]] as const)orders.push(await command({type:'order',variantId,mode,quantity,channel:'local'}))
  await command({type:'movement',variantId:v10,kind:'incoming',quantity:2,reason:'Reposición por la tarde'})
  state=await load();expect(state.variants.find(v=>v.id===v10)!.stock).toBe(4);expect(state.variants.find(v=>v.id===v5)!.stock).toBe(1);expect(state.products.find(p=>p.id===productId)!.looseKg).toBe(18)
  await command({type:'order',variantId:v10,mode:'loose',quantity:19,channel:'local'},randomUUID(),400)
  await command({type:'movement',variantId:v10,kind:'open',quantity:5,reason:'No debe permitir exceso'},randomUUID(),400)
  // Use the real public checkout, with a synthetic unpublished product made public only in LOCAL.
  const imagePath=`local-tests/day-${productId}.png`
  expect((await admin.storage.from('product-images').upload(imagePath,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOuoAAAAASUVORK5CYII=','base64'),{contentType:'image/png'})).error).toBeNull()
  expect((await admin.from('products').update({image_path:imagePath}).eq('id',productId)).error).toBeNull()
  const pet=await admin.from('pet_types').select('id').eq('slug','perros').single();expect(pet.error).toBeNull()
  expect((await admin.from('product_pet_types').insert({product_id:productId,pet_type_id:pet.data!.id})).error).toBeNull()
  expect((await admin.from('products').update({published:true}).eq('id',productId)).error).toBeNull()
  const anon=createClient(status.API_URL,status.ANON_KEY,{auth:{persistSession:false}})
  const web=await anon.rpc('create_public_order',{p_checkout_key:randomUUID(),p_customer:{name:'Prueba diaria',phone:'0000000000'},p_delivery:{type:'retiro'},p_payment_method:'local',p_items:[{variantId:v10,mode:'package',quantity:2}]});expect(web.error).toBeNull()
  state=await load();expect(state.variants.find(v=>v.id===v10)!.stock).toBe(2)
  expect((await client.rpc('update_order_status',{p_order_id:web.data.id,p_status:'cancelled'})).error).toBeNull()
  state=await load();expect(state.variants.find(v=>v.id===v10)!.stock).toBe(4);expect(state.products.find(p=>p.id===productId)!.looseKg).toBe(18)
  expect((await admin.from('products').update({published:false}).eq('id',productId)).error).toBeNull()
  const sold=await client.from('orders').select('total,payment_status,status').in('id',orders);expect(sold.error).toBeNull();expect(sold.data!.every(o=>o.payment_status==='pending'&&o.status==='completed')).toBe(true)
  expect(sold.data!.reduce((sum,o)=>sum+Number(o.total),0)).toBe(25100)
  const document=monthTemplate(2026,12);document.cells.A7.value=21900;document.cells.B7.value=3200;document.cells.G7.value=500;document.cells.G8.value=100;document.cells.H7.value=20000
  const sheet:MonthlySheet={id:sheetId,name:`DIA ${sheetId.slice(0,8)}`,revision:0,document}
  const saved=await fetch(base+'/api/admin/hojas',{method:'POST',headers,body:JSON.stringify({...sheet,operationId:randomUUID()})});expect(saved.status).toBe(200);sheetCreated=true
  const reopened=await (await fetch(base+'/api/admin/hojas',{headers})).json(),persisted=reopened.sheets.find((s:MonthlySheet)=>s.id===sheetId),calc=calculator([persisted])
  for(const [address,value]of Object.entries({E4:25100,E5:6659,G6:600,F1:6059,H5:20000}))expect(calc.value(sheet.name,address)).toBe(value)
  const emptyMonth=monthTemplate(2027,1);expect(emptyMonth.cells.A7.value).toBe('')
  const after=await load();for(const v of before.variants)expect(after.variants.find(x=>x.id===v.id)).toEqual(v)
  await fs.mkdir('.local-planilla/review',{recursive:true});await fs.writeFile('.local-planilla/review/day.json',JSON.stringify({result:'PASS',localOnly:true,closed10kg:4,closed5kg:1,looseKg:18,localSales:25100,expenses:600,monthlyRent:6059,paymentsPending:true,webCancellationRestoredStock:true,preexistingInventoryUnchanged:true},null,2))
 }finally{
  if(created){await admin.from('products').update({published:false}).eq('id',productId);for(const variantId of [v10,v5])await command({type:'movement',variantId,kind:'adjust_bag',quantity:0,reason:'Retiro ejemplo diario'});await command({type:'movement',variantId:v10,kind:'adjust_loose',quantity:0,reason:'Retiro ejemplo diario'});await command({type:'archive',productId,archived:true});await admin.storage.from('product-images').remove([`local-tests/day-${productId}.png`])}
  if(sheetCreated){for(const table of ['admin_sheet_operations','admin_sheet_history'])await admin.from(table).delete().eq('sheet_id',sheetId);await admin.from('admin_sheets').delete().eq('id',sheetId)}
 }
},60000)
