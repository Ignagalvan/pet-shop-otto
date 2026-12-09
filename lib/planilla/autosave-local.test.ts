import {it,expect} from 'vitest'
import fs from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {createServerClient} from '@supabase/ssr'
import {createClient} from '@supabase/supabase-js'
import {StockEditor,stockValue} from './stock-editor'
import {DocumentEditor} from './document-editor'
import ExcelJS from 'exceljs'
import {monthTemplate,type MonthlySheet} from './monthly'
import type {SheetState,SheetCommand} from './model'
it.runIf(process.env.OTTO_AUTOSAVE_LIVE==='1')('verifica autoguardado, deshacer y lotes atómicos solo contra Supabase local',async()=>{
 const base='http://127.0.0.1:3130',status=JSON.parse(execFileSync(process.execPath,['node_modules/supabase/dist/supabase.js','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}));expect(status.API_URL).toBe('http://127.0.0.1:54321')
 let cookies:{name:string;value:string}[]=[]
 const client=createServerClient(status.API_URL,status.ANON_KEY,{cookies:{getAll:()=>cookies,setAll:v=>{cookies=v}}})
 expect((await client.auth.signInWithPassword(JSON.parse(await fs.readFile('.local-planilla/integrated-credentials.json','utf8')))).error).toBeNull()
 const headers={cookie:cookies.map(c=>`${c.name}=${c.value}`).join('; '),origin:base,'Content-Type':'application/json'}
 const load=async()=>{const r=await fetch(`${base}/api/admin/planilla`,{headers});expect(r.status).toBe(200);return await r.json() as SheetState}
 const batch=async(payload:unknown,code=200)=>{const r=await fetch(`${base}/api/admin/planilla`,{method:'POST',headers,body:JSON.stringify(payload)}),d=await r.json();expect(r.status,JSON.stringify(d)).toBe(code);return d as SheetState}
 const command=async(c:SheetCommand)=>batch({command:c,revision:(await load()).revision,operationId:randomUUID()})
 const before=await load(),productId=randomUUID(),variantId=randomUUID(),sheetId=randomUUID(),sku=`AUTO-${variantId}`
 let productCreated=false,sheetCreated=false
 try{
  await batch({command:{type:'product',data:{name:`PRUEBA AUTOGUARDADO ${productId}`,brand:'Pruebas locales',category:'Alimentos',description:'Ejemplo local descartable',image:''}},revision:before.revision,operationId:productId});productCreated=true
  await batch({command:{type:'variant',productId,data:{sku,label:'PRUEBA AUTO 10 KG',cost:10000,markup:35,kgMarkup:60,rounding:100,weightKg:10}},revision:(await load()).revision,operationId:variantId})
  await command({type:'movement',variantId,kind:'incoming',quantity:3,reason:'Prueba autoguardado'})
  await command({type:'loose_basis',productId,variantId})
  const controller=new StockEditor(await load(),{load,send:b=>batch({type:'cell_batch',...b})})
  controller.commit({variantId,column:8,before:stockValue(controller.getSnapshot().data,variantId,8),value:1900})
  controller.commit({variantId,column:5,before:13500,value:15000})
  await viSettle(controller);expect(stockValue(await load(),variantId,8)).toBe(1900)
  await controller.undo();expect(stockValue(await load(),variantId,5)).toBe(13500)
  await controller.undo();expect(stockValue(await load(),variantId,8)).toBe(1600)
  await controller.redo();expect(stockValue(await load(),variantId,8)).toBe(1900)
  controller.commit({variantId,column:2,before:10000,value:12000});await viSettle(controller)
  expect(stockValue(await load(),variantId,5)).toBe(16200)
  await controller.undo();const restored=await load();expect(stockValue(restored,variantId,8)).toBe(1900);expect(stockValue(restored,variantId,5)).toBe(13500);expect(stockValue(restored,variantId,2)).toBe(10000)
  controller.commit({variantId,column:2,before:10000,value:64510});await viSettle(controller)
  controller.commit({variantId,column:4,before:22578.5,value:23000});await viSettle(controller)
  expect(stockValue(await load(),variantId,4)).toBe(23000);expect(stockValue(await load(),variantId,5)).toBe(87600)
  await controller.undo();expect(controller.getSnapshot().error).toBe('');expect(stockValue(await load(),variantId,4)).toBe(22578.5)
  await controller.redo();expect(controller.getSnapshot().error).toBe('');expect(stockValue(await load(),variantId,4)).toBe(23000)
  await controller.undo();await controller.undo()
  const current=await load()
  const payload={type:'cell_batch',operationId:randomUUID(),revision:current.revision,commands:[{type:'variant_sale',variantId,mode:'bag',price:22222},{type:'movement',variantId,kind:'adjust_bag',quantity:1.5,reason:'Debe revertir todo'}]}
  await batch(payload,400);const rolled=await load();expect(rolled.revision).toBe(current.revision);expect(stockValue(rolled,variantId,5)).toBe(13500)
  const valid={...payload,operationId:randomUUID(),commands:[{type:'variant_label',variantId,label:'PRUEBA AUTO RENOMBRADA'}]}
  const once=await batch(valid),twice=await batch(valid);expect(twice.revision).toBe(once.revision)
  await batch({...valid,commands:[{type:'variant_label',variantId,label:'Otra cosa'}]},400)
  const doc=monthTemplate(2027,1)
  const saveSheet=async(s:MonthlySheet&{operationId:string})=>{const r=await fetch(`${base}/api/admin/hojas`,{method:'POST',headers,body:JSON.stringify(s)}),d=await r.json();expect(r.status,JSON.stringify(d)).toBe(200);return d as MonthlySheet}
  const saved=await saveSheet({id:sheetId,name:`AUTO ${sheetId.slice(0,8)}`,revision:0,document:doc,operationId:randomUUID()});sheetCreated=true
  const monthly=new DocumentEditor(saved,saveSheet),edited=structuredClone(doc);edited.cells.A7.value=100;monthly.change(edited);await monthly.flush();expect(monthly.getSnapshot().pending).toBe(false)
  monthly.undo();await monthly.flush();expect(monthly.getSnapshot().sheet.document.cells.A7.value).toBe('');expect(monthly.getSnapshot().canRedo).toBe(true)
  monthly.redo();await monthly.flush();expect(monthly.getSnapshot().sheet.document.cells.A7.value).toBe(100)
  const exported=await fetch(`${base}/api/admin/planilla?export=full`,{headers});expect(exported.status).toBe(200)
  const book=new ExcelJS.Workbook();await book.xlsx.load(new Uint8Array(await exported.arrayBuffer()) as unknown as Parameters<typeof book.xlsx.load>[0]);expect(book.getWorksheet('STOCK Y PRECIO')).toBeTruthy();expect(book.getWorksheet(saved.name)!.getCell('A7').value).toBe(100)
  const after=await load();for(const v of before.variants)expect(after.variants.find(x=>x.id===v.id)).toEqual(v);for(const p of before.products)expect(after.products.find(x=>x.id===p.id)).toEqual(p)
 }finally{
  if(productCreated){await command({type:'movement',variantId,kind:'adjust_bag',quantity:0,reason:'Retiro de ejemplo local'});await command({type:'movement',variantId,kind:'adjust_loose',quantity:0,reason:'Retiro de ejemplo local'});await command({type:'archive',productId,archived:true})}
  if(sheetCreated){const admin=createClient(status.API_URL,status.SERVICE_ROLE_KEY,{auth:{persistSession:false}});for(const table of ['admin_sheet_operations','admin_sheet_history'])expect((await admin.from(table).delete().eq('sheet_id',sheetId)).error).toBeNull();expect((await admin.from('admin_sheets').delete().eq('id',sheetId)).error).toBeNull()}
 }
},60000)
async function viSettle(editor:StockEditor){for(let i=0;i<100;i++){if(editor.getSnapshot().error)throw Error(editor.getSnapshot().error);if(!editor.getSnapshot().pending)return;await new Promise(resolve=>setTimeout(resolve,30))}throw Error('El autoguardado no terminó')}
