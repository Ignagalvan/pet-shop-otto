import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {createServerClient} from '@supabase/ssr'
import {createClient} from '@supabase/supabase-js'
const base='http://127.0.0.1:3130',file='.local-planilla/review/ui-fixture.json'
const status=JSON.parse(execFileSync(process.execPath,['node_modules/supabase/dist/supabase.js','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}));assert.equal(status.API_URL,'http://127.0.0.1:54321')
let cookies=[];const client=createServerClient(status.API_URL,status.ANON_KEY,{cookies:{getAll:()=>cookies,setAll:c=>{cookies=c}}})
assert.equal((await client.auth.signInWithPassword(JSON.parse(await fs.readFile('.local-planilla/integrated-credentials.json','utf8')))).error,null)
const headers={cookie:cookies.map(c=>`${c.name}=${c.value}`).join('; '),origin:base,'Content-Type':'application/json'},admin=createClient(status.API_URL,status.SERVICE_ROLE_KEY,{auth:{persistSession:false}})
const load=async()=>await (await fetch(base+'/api/admin/planilla',{headers})).json()
async function save(command,id=randomUUID()){const r=await fetch(base+'/api/admin/planilla',{method:'POST',headers,body:JSON.stringify({command,revision:(await load()).revision,operationId:id})});assert.equal(r.status,200,await r.text());return id}
if(process.argv[2]==='setup'){
 const productId=randomUUID(),v10=randomUUID(),v5=randomUUID(),name=`PRUEBA CELULAR ${productId.slice(0,8)}`,imagePath=`local-tests/ui-${productId}.png`
 await save({type:'product',data:{name,brand:'Pruebas locales',category:'Alimentos',description:'Producto sintético solo para validar celular',image:''}},productId)
 for(const [id,weightKg,cost]of [[v10,10,10000],[v5,5,6000]]){await save({type:'variant',productId,data:{sku:`UI-${id}`,label:`Bolsa ${weightKg} kg`,weightKg,cost,markup:35,kgMarkup:60,rounding:100}},id);await save({type:'movement',variantId:id,kind:'incoming',quantity:3,reason:'Ejemplo de interfaz local'})}
 await save({type:'loose_basis',productId,variantId:v10});await save({type:'movement',variantId:v10,kind:'open',quantity:1,reason:'Suelto para verificar celular'})
 assert.equal((await admin.storage.from('product-images').upload(imagePath,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOuoAAAAASUVORK5CYII=','base64'),{contentType:'image/png'})).error,null)
 await admin.from('products').update({image_path:imagePath}).eq('id',productId)
 const pet=await admin.from('pet_types').select('id').eq('slug','perros').single();assert.equal(pet.error,null);assert.equal((await admin.from('product_pet_types').insert({product_id:productId,pet_type_id:pet.data.id})).error,null)
 await save({type:'publish',productId,published:true})
 await fs.mkdir('.local-planilla/review',{recursive:true});await fs.writeFile(file,JSON.stringify({productId,v10,v5,name,imagePath}));console.log(JSON.stringify({localOnly:true,name,url:`${base}/producto/producto-${productId}`}))
}else if(process.argv[2]==='cleanup'){
 const f=JSON.parse(await fs.readFile(file,'utf8'));assert.match(f.name,/^PRUEBA CELULAR /)
 await save({type:'publish',productId:f.productId,published:false});for(const variantId of [f.v10,f.v5])await save({type:'movement',variantId,kind:'adjust_bag',quantity:0,reason:'Retiro ejemplo de interfaz'});await save({type:'movement',variantId:f.v10,kind:'adjust_loose',quantity:0,reason:'Retiro ejemplo de interfaz'});await save({type:'archive',productId:f.productId,archived:true});await admin.storage.from('product-images').remove([f.imagePath]);console.log('Ejemplo de interfaz retirado; historial local conservado.')
}else throw Error('Usá setup o cleanup')
