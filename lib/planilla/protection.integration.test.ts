import {PGlite} from '@electric-sql/pglite'
import {readFile,readdir} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {it,expect} from 'vitest'
it('protección persistida bloquea escritura manual, no movimientos ni precios derivados; reintentos no duplican',async()=>{
 const db=new PGlite()
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid,bucket_id text);create publication supabase_realtime;`)
  for(const file of(await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')&&!/verify|clear_test|disable_unverified|batch_product|publish_ready|product_descriptions|complete_ready/.test(f)).sort())await db.exec((await readFile('supabase/migrations/'+file,'utf8')).replaceAll('\r\n','\n').replace('create extension if not exists pgcrypto;',''))
  const actor=randomUUID(),pid=randomUUID(),vid=randomUUID()
  await db.query('insert into auth.users(id,email) values($1,$2)',[actor,'protection@example.invalid']);await db.query("insert into profiles(id,role) values($1,'owner')",[actor]);await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor])
  await db.query("insert into products(id,name,slug) values($1,'Prueba protección','proteccion')",[pid]);await db.query("insert into product_variants(id,product_id,presentation,package_weight_kg,package_price,kg_price,sells_by_kg) values($1,$2,'10 kg',10,13500,1600,true)",[vid,pid]);await db.query('insert into inventory(variant_id,quantity) values($1,3)',[vid]);await db.query('insert into variant_costs(variant_id,purchase_cost,package_margin_percent,kg_margin_percent,rounding_step) values($1,10000,35,60,100)',[vid])
  const snapshot=async()=>(await db.query<{s:{revision:number;variants:{id:string;stock:number;cost:number;actualPackagePrice:number}[]}}>('select get_admin_worksheet() s')).rows[0].s
  const createItem={type:'create_product',product:{name:'Alta atómica',brand:'Prueba',category:'Alimento',description:'Prueba de alta',image:''},variant:{sku:'ATOMIC-10',label:'Bolsa 10 kg',weightKg:10,cost:10000,markup:35,kgMarkup:60,rounding:100},stock:3}
  await db.exec("insert into categories(name,slug) values('Alimento','alimento')")
  const createId=randomUUID(),createRevision=(await snapshot()).revision
  await db.query('select apply_admin_worksheet($1,$2,$3::jsonb)',[createId,createRevision,JSON.stringify(createItem)])
  await db.query('select apply_admin_worksheet($1,$2,$3::jsonb)',[createId,createRevision,JSON.stringify(createItem)])
  const created=(await db.query<{id:string}>("select id from products where name='Alta atómica'")).rows;expect(created).toHaveLength(1)
  expect(Number((await db.query<{quantity:number}>("select quantity from inventory join product_variants v on v.id=variant_id where v.product_id=$1",[created[0].id])).rows[0].quantity)).toBe(3)
  await expect(db.query('select apply_admin_worksheet($1,$2,$3::jsonb)',[randomUUID(),(await snapshot()).revision,JSON.stringify({...createItem,product:{...createItem.product,name:'No debe quedar'},variant:{...createItem.variant,cost:-1}})])).rejects.toThrow()
  expect((await db.query("select id from products where name='No debe quedar'")).rows).toHaveLength(0)
  await db.query('select apply_admin_worksheet($1,$2,$3::jsonb)',[randomUUID(),(await snapshot()).revision,JSON.stringify({type:'create_presentation',productId:created[0].id,variant:{...createItem.variant,sku:'ATOMIC-5',label:'Bolsa 5 kg',weightKg:5},stock:2})])
  expect((await db.query('select id from product_variants where product_id=$1',[created[0].id])).rows).toHaveLength(2)
  const added=(await db.query<{presentation:string;package_weight_kg:string}>("select presentation,package_weight_kg from product_variants where sku='ATOMIC-5'")).rows[0]
  expect(added.presentation).toBe('Bolsa 5 kg');expect(Number(added.package_weight_kg)).toBe(5)
  await db.query('select apply_admin_worksheet($1,$2,$3::jsonb)',[randomUUID(),(await snapshot()).revision,JSON.stringify({type:'product',id:created[0].id,data:{...createItem.product,brand:'Marca nueva desde planilla'}})])
  expect((await db.query<{brand:string}>("select b.name brand from products p join brands b on b.id=p.brand_id where p.id=$1",[created[0].id])).rows[0].brand).toBe('Marca nueva desde planilla')
  expect(Number((await db.query<{quantity:string}>("select i.quantity from inventory i join product_variants v on v.id=i.variant_id where v.sku='ATOMIC-5'")).rows[0].quantity)).toBe(2)
  const keys=[`${vid}:1`,`${vid}:2`,`${vid}:5`],op=randomUUID()
  const protect=async(rev:number,cells:string[],id=randomUUID())=>(await db.query<{p:{revision:number;cells:string[]}}>('select set_worksheet_cell_protection($1,$2::jsonb,$3) p',[rev,JSON.stringify(cells),id])).rows[0].p
  const saved=await protect(0,keys,op);expect(saved.cells).toHaveLength(3);expect((await protect(0,keys,op)).revision).toBe(1)
  await expect(protect(0,[],randomUUID())).rejects.toThrow(/otra ventana/)
  const manual=async(commands:unknown[],id=randomUUID())=>db.query('select apply_admin_worksheet_batch($1,$2,$3::jsonb)',[id,(await snapshot()).revision,JSON.stringify(commands)])
  await expect(manual([{type:'movement',variantId:vid,kind:'adjust_bag',quantity:99,reason:'No permitido'}])).rejects.toThrow(/bloqueada/)
  await expect(manual([{type:'variant_sale',variantId:vid,mode:'bag',price:1}])).rejects.toThrow(/bloqueada/)
  const data={sku:'LOCK-10',label:'10 kg',weightKg:10,cost:11000,markup:35,kgMarkup:60,rounding:100}
  await expect(manual([{type:'variant',id:vid,productId:pid,data}])).rejects.toThrow(/bloqueada/)
  await protect(1,[`${vid}:1`,`${vid}:5`])
  // A locked final price still recalculates after an unlocked purchase-cost edit.
  await manual([{type:'variant',id:vid,productId:pid,data}]);expect((await snapshot()).variants.find(v=>v.id===vid)?.actualPackagePrice).toBe(14900)
  const revision=(await snapshot()).revision,opening=randomUUID(),command={type:'movement',variantId:vid,kind:'open',quantity:1,reason:'Abrir desde botón'}
  await db.query('select apply_admin_worksheet($1,$2,$3::jsonb)',[opening,revision,JSON.stringify(command)]);await db.query('select apply_admin_worksheet($1,$2,$3::jsonb)',[opening,revision,JSON.stringify(command)])
  expect((await snapshot()).variants.find(v=>v.id===vid)?.stock).toBe(2)
  expect(Number((await db.query<{q:string}>('select quantity_kg::text q from loose_inventory where stock_group_key=(select stock_group_key from products where id=$1)',[pid])).rows[0].q)).toBe(10)
  await protect(2,[]);await manual([{type:'movement',variantId:vid,kind:'adjust_bag',quantity:4,reason:'Corrección desbloqueada'}]);expect((await snapshot()).variants.find(v=>v.id===vid)?.stock).toBe(4)
  await db.query("select set_config('request.jwt.claim.sub','',false)");await expect(protect(3,[])).rejects.toThrow(/permiso/)
 }finally{await db.close()}
},30000)
