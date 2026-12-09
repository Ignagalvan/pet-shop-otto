import {it,expect} from 'vitest'
import fs from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {createServerClient} from '@supabase/ssr'
import type {SheetState,SheetCommand} from './model'

it.runIf(process.env.OTTO_PROTECTION_LIVE==='1')('verifica protección por HTTP y movimientos reales solo en Supabase local',async()=>{
 const base='http://127.0.0.1:3130',status=JSON.parse(execFileSync(process.execPath,['node_modules/supabase/dist/supabase.js','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}));expect(status.API_URL).toBe('http://127.0.0.1:54321')
 let cookies:{name:string;value:string}[]=[]
 const client=createServerClient(status.API_URL,status.ANON_KEY,{cookies:{getAll:()=>cookies,setAll:c=>{cookies=c}}})
 expect((await client.auth.signInWithPassword(JSON.parse(await fs.readFile('.local-planilla/integrated-credentials.json','utf8')))).error).toBeNull()
 const headers={cookie:cookies.map(c=>`${c.name}=${c.value}`).join('; '),origin:base,'Content-Type':'application/json'}
 const get=async(path:string)=>{const r=await fetch(base+path,{headers});const d=await r.json();expect(r.ok,JSON.stringify(d)).toBe(true);return d}
 const state=async()=>await get('/api/admin/planilla') as SheetState
 const post=async(path:string,body:unknown,expected=200)=>{const r=await fetch(base+path,{method:'POST',headers,body:JSON.stringify(body)}),d=await r.json();expect(r.status,JSON.stringify(d)).toBe(expected);return d}
 const cmd=async(command:SheetCommand,id=randomUUID())=>post('/api/admin/planilla',{command,revision:(await state()).revision,operationId:id})
 const protect=async(cells:string[])=>post('/api/admin/planilla/proteccion',{revision:(await get('/api/admin/planilla/proteccion')).revision,cells,operationId:randomUUID()})
 const before=await state(),pid=randomUUID(),vid=randomUUID();let created=false
 try{
  await cmd({type:'product',data:{name:`PRUEBA PROTECCION ${pid}`,brand:'Pruebas locales',category:'Alimentos',description:'Ejemplo aislado de protección',image:''}},pid);created=true
  await cmd({type:'variant',productId:pid,data:{sku:'PROTECT-'+vid,label:'Bolsa 10 kg',cost:10000,markup:35,kgMarkup:60,rounding:100,weightKg:10}},vid)
  await cmd({type:'movement',variantId:vid,kind:'incoming',quantity:3,reason:'Stock sintético local'})
  await cmd({type:'loose_basis',productId:pid,variantId:vid})
  const original=(await get('/api/admin/planilla/proteccion')).cells as string[]
  await protect([...original,`${vid}:1`,`${vid}:2`,`${vid}:5`])
  const batch=async(commands:unknown[],expected=200)=>post('/api/admin/planilla',{type:'cell_batch',commands,revision:(await state()).revision,operationId:randomUUID()},expected)
  await batch([{type:'movement',variantId:vid,kind:'adjust_bag',quantity:99,reason:'Bloqueo debe rechazar'}],400)
  const operationId=randomUUID(),opening={type:'movement',variantId:vid,kind:'open',quantity:1,reason:'Abrir con celda bloqueada'} as const
  await cmd(opening,operationId);await cmd(opening,operationId)
  let s=await state();expect(s.variants.find(v=>v.id===vid)?.stock).toBe(2);expect(s.products.find(p=>p.id===pid)?.looseKg).toBe(10)
  const dashboardBefore=await client.rpc('get_admin_dashboard_stats');expect(dashboardBefore.error).toBeNull()
  const bagOrder=randomUUID(),looseOrder=randomUUID(),sale={type:'order',variantId:vid,mode:'bag',quantity:1,channel:'local',reason:'Venta sintética con stock bloqueado'} as const
  await cmd(sale,bagOrder);await cmd(sale,bagOrder)
  await cmd({type:'order',variantId:vid,mode:'loose',quantity:.25,channel:'local',reason:'Venta suelta sintética'},looseOrder)
  const sales=await client.from('orders').select('id,total,status,payment_status').in('id',[bagOrder,looseOrder]);expect(sales.error).toBeNull();expect(sales.data).toHaveLength(2)
  for(const order of sales.data!){expect(order.status).toBe('completed');expect(order.payment_status).toBe('pending')}
  const amount=sales.data!.reduce((n,o)=>n+Number(o.total),0),dashboardAfter=await client.rpc('get_admin_dashboard_stats');expect(dashboardAfter.error).toBeNull()
  for(const metric of ['todaySales','weekSales','monthSales'])expect(Number(dashboardAfter.data[metric])-Number(dashboardBefore.data[metric])).toBeCloseTo(amount,2)
  expect(Number(dashboardAfter.data.todayOrders)-Number(dashboardBefore.data.todayOrders)).toBe(2)
  expect(Number(dashboardAfter.data.activeOrders)).toBe(Number(dashboardBefore.data.activeOrders))
  expect(Number(dashboardAfter.data.inventoryUnits)).toBe(Number(dashboardBefore.data.inventoryUnits)-1)
  s=await state();expect(s.variants.find(v=>v.id===vid)?.stock).toBe(1);expect(s.products.find(p=>p.id===pid)?.looseKg).toBe(9.75)
  const current=(await get('/api/admin/planilla/proteccion')).cells as string[];await protect(current.filter(k=>k!==`${vid}:2`))
  await batch([{type:'variant',id:vid,productId:pid,data:{sku:'PROTECT-'+vid,label:'Bolsa 10 kg',cost:11000,markup:35,kgMarkup:60,rounding:100,weightKg:10}}])
  expect((await state()).variants.find(v=>v.id===vid)?.actualPackagePrice).toBe(14900)
  const after=await state();expect(after.variants.filter(v=>v.id!==vid)).toEqual(before.variants)
  expect(after.products.filter(p=>p.id!==pid)).toEqual(before.products)
 }finally{
  const current=(await get('/api/admin/planilla/proteccion')).cells as string[];await protect(current.filter(k=>!k.startsWith(vid+':')))
  if(created){const s=await state();if(s.variants.some(v=>v.id===vid)){await cmd({type:'movement',variantId:vid,kind:'adjust_bag',quantity:0,reason:'Retiro del ejemplo de protección'});await cmd({type:'movement',variantId:vid,kind:'adjust_loose',quantity:0,reason:'Retiro del ejemplo de protección'})}await cmd({type:'archive',productId:pid,archived:true})}
 }
},60000)
