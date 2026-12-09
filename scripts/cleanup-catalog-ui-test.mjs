// Archive only the exact synthetic product created in the browser verification.
import fs from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {createClient} from '@supabase/supabase-js'
const status=JSON.parse(execFileSync(process.execPath,['node_modules/supabase/dist/supabase.js','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}))
if(status.API_URL!=='http://127.0.0.1:54321')throw Error('Se requiere la base local aislada')
const client=createClient(status.API_URL,status.ANON_KEY,{auth:{persistSession:false}})
if((await client.auth.signInWithPassword(JSON.parse(await fs.readFile('.local-planilla/integrated-credentials.json','utf8')))).error)throw Error('No se pudo autenticar la prueba local')
async function state(){const r=await client.rpc('get_admin_worksheet');if(r.error)throw r.error;return r.data}
let snapshot=await state();const variant=snapshot.variants.find(v=>v.sku==='UI-ENTREGA-0812')
if(!variant){console.log('No existe el alta sintética de UI');process.exit(0)}
const product=snapshot.products.find(p=>p.id===variant.productId)
if(product?.archived){console.log('El alta sintética ya estaba archivada');process.exit(0)}
if(product?.name!=='PRUEBA UI ENTREGA 0812'||variant.cost!==1000||variant.stock!==2||variant.weightKg!==10||snapshot.variants.filter(v=>v.productId===product.id).length!==1)throw Error('El producto ya no coincide con la prueba. Se conserva sin cambios.')
const orders=await client.from('order_items').select('id').eq('variant_id',variant.id);if(orders.error)throw orders.error;if(orders.data.length)throw Error('El producto tiene pedidos. Se conserva sin cambios.')
for(const command of [{type:'movement',variantId:variant.id,kind:'adjust_bag',quantity:0,reason:'Retiro del alta sintética de prueba de interfaz'},{type:'archive',productId:product.id,archived:true}]){
 const r=await client.rpc('apply_admin_worksheet',{p_operation_id:randomUUID(),p_revision:snapshot.revision,p_command:command});if(r.error)throw r.error;snapshot=r.data
}
console.log('Alta sintética UI-ENTREGA-0812 archivada con saldo cero. No se modificaron productos del cliente.')
