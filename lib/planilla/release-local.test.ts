import {it,expect} from 'vitest'
import fs from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {createServerClient} from '@supabase/ssr'
import {createClient} from '@supabase/supabase-js'
import ExcelJS from 'exceljs'
import {blankDocument} from './monthly'
import type {SheetCommand,SheetState} from './model'

it.runIf(process.env.OTTO_RELEASE_LIVE==='1')('ensaya build de producción contra base local: permisos, alta atómica, stock, ventas, cancelación y XLSX',async()=>{
 const base='http://127.0.0.1:3160',status=JSON.parse(execFileSync(process.execPath,['node_modules/supabase/dist/supabase.js','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}));expect(status.API_URL).toBe('http://127.0.0.1:54321')
 let cookies:{name:string;value:string}[]=[]
 const client=createServerClient(status.API_URL,status.ANON_KEY,{cookies:{getAll:()=>cookies,setAll:c=>{cookies=c}}}),admin=createClient(status.API_URL,status.SERVICE_ROLE_KEY,{auth:{persistSession:false}})
 expect((await client.auth.signInWithPassword(JSON.parse(await fs.readFile('.local-planilla/integrated-credentials.json','utf8')))).error).toBeNull()
 const headers={cookie:cookies.map(c=>`${c.name}=${c.value}`).join('; '),origin:base,'Content-Type':'application/json'}
 const json=async(path:string,body?:unknown,code=200)=>{const r=await fetch(base+path,{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})}),d=await r.json();expect(r.status,JSON.stringify(d)).toBe(code);return d}
 const state=async()=>await json('/api/admin/planilla') as SheetState
 const cmd=async(command:SheetCommand,id=randomUUID())=>json('/api/admin/planilla',{command,operationId:id,revision:(await state()).revision})
 expect((await fetch(base+'/api/admin/planilla')).status).toBe(401)
 expect((await fetch(base+'/api/admin/hojas')).status).toBe(401)
 expect((await fetch(base+'/api/admin/planilla',{method:'POST',headers:{...headers,origin:'https://evil.invalid'},body:'{}'})).status).toBe(403)
 expect((await fetch(base+'/api/admin/planilla',{method:'POST',headers:{cookie:headers.cookie,'Content-Type':'application/json'},body:'{}'})).status).toBe(403)
 for(const route of ['/revision-local','/prueba-whatsapp','/api/planilla-local'])expect((await fetch(base+route)).status).toBe(404)
 const page=await fetch(base+'/admin/productos',{headers});expect(page.status).toBe(200);const html=await page.text();expect(html).toContain('Planilla del negocio');expect(html).not.toContain('PRUEBA LOCAL · Base')
 expect((await json('/api/admin/planilla?metadata=1')).categories).toContain('Alimentos')
 const before=await state(),sku='RELEASE-'+randomUUID(),operationId=randomUUID(),sheetId=randomUUID(),sheetName='PRUEBA-'+sheetId.slice(0,8)
 let pid:string|undefined,sheetCreated=false
 try{
  const variant={sku,label:'Bolsa 10 kg',cost:10000,markup:35,kgMarkup:60,rounding:100,weightKg:10}
  const create={type:'create_product',product:{name:'PRUEBA RELEASE '+sku,brand:'Prueba local',category:'Alimentos',description:'Alta sintética de ensayo local',image:''},variant,stock:3} as const
  const s=await cmd(create,operationId) as SheetState,v=s.variants.find(v=>v.sku===sku)!;pid=v.productId;expect(v.stock).toBe(3);expect(s.products.find(p=>p.id===pid)?.published).toBe(false)
  await cmd(create,operationId);expect((await state()).variants.filter(v=>v.sku===sku)).toHaveLength(1)
  await cmd({type:'create_presentation',productId:pid,variant:{...variant,sku:sku+'-5',label:'Bolsa 5 kg',weightKg:5},stock:1});expect((await state()).variants.filter(v=>v.productId===pid)).toHaveLength(2)
  await cmd({type:'loose_basis',productId:pid,variantId:v.id});await cmd({type:'movement',variantId:v.id,kind:'open',quantity:1,reason:'Apertura sintética de ensayo'})
  const dashboardBefore=await client.rpc('get_admin_dashboard_stats'),bagOrder=randomUUID()
  await cmd({type:'order',variantId:v.id,mode:'bag',quantity:1,channel:'local'},bagOrder);await cmd({type:'order',variantId:v.id,mode:'loose',quantity:.25,channel:'local'})
  const sold=await state();expect(sold.variants.find(n=>n.id===v.id)?.stock).toBe(1);expect(sold.products.find(n=>n.id===pid)?.looseKg).toBe(9.75)
  const dashboard=await client.rpc('get_admin_dashboard_stats');expect(Number(dashboard.data.todaySales)-Number(dashboardBefore.data.todaySales)).toBe(13900)
  const order=await client.from('orders').select('payment_status').eq('id',bagOrder).single();expect(order.data?.payment_status).toBe('pending')
  expect((await client.rpc('update_order_status',{p_order_id:bagOrder,p_status:'cancelled'})).error).toBeNull();expect((await state()).variants.find(n=>n.id===v.id)?.stock).toBe(2);expect((await state()).variants.find(n=>n.id===v.id)?.incoming).toBe(3)
  const document=blankDocument();document.cells.A1={value:'=B1*2',locked:true};document.cells.B1={value:5}
  const sheet=await json('/api/admin/hojas',{id:sheetId,name:sheetName,revision:0,operationId:randomUUID(),document});sheetCreated=true;expect(sheet.document.cells.A1.locked).toBe(true)
  const response=await fetch(base+'/api/admin/planilla?export=full',{headers});expect(response.status).toBe(200);const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(await response.arrayBuffer());expect(workbook.getWorksheet(sheetName)?.getCell('A1').result).toBe(10);expect(workbook.getWorksheet('STOCK Y PRECIO')).toBeTruthy()
  const after=await state();expect(after.variants.filter(v=>v.productId!==pid)).toEqual(before.variants);expect(after.products.filter(p=>p.id!==pid)).toEqual(before.products)
 }finally{
  if(pid){const current=await state();for(const v of current.variants.filter(v=>v.productId===pid)){await cmd({type:'movement',variantId:v.id,kind:'adjust_bag',quantity:0,reason:'Retiro de stock sintético de ensayo'})}const first=current.variants.find(v=>v.productId===pid);if(first)await cmd({type:'movement',variantId:first.id,kind:'adjust_loose',quantity:0,reason:'Retiro de kilos sintéticos de ensayo'});await cmd({type:'archive',productId:pid,archived:true})}
  if(sheetCreated){expect((await admin.from('admin_sheet_history').delete().eq('sheet_id',sheetId)).error).toBeNull();expect((await admin.from('admin_sheet_operations').delete().eq('sheet_id',sheetId)).error).toBeNull();expect((await admin.from('admin_sheets').delete().eq('id',sheetId)).error).toBeNull()}
 }
},60000)
