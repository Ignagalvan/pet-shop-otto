import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
const base = 'http://127.0.0.1:3130'
const status = JSON.parse(execFileSync(process.execPath, ['node_modules/supabase/dist/supabase.js', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
assert.equal(status.API_URL, 'http://127.0.0.1:54321')
const credentials = JSON.parse(await fs.readFile('.local-planilla/integrated-credentials.json', 'utf8'))
let cookies = []
const client = createServerClient(status.API_URL, status.ANON_KEY, { cookies: { getAll: () => cookies, setAll: values => { cookies = values } } })
const login = await client.auth.signInWithPassword(credentials)
assert.equal(login.error, null)
const cookie = cookies.map(c => `${c.name}=${c.value}`).join('; ')
let state
async function read() { const r = await fetch(`${base}/api/admin/planilla`, { headers: { cookie } }); const d = await r.json(); assert.equal(r.status, 200, JSON.stringify(d)); state = d; return d }
async function save(command, revision = state.revision, id = randomUUID(), expected = 200) {
  const r = await fetch(`${base}/api/admin/planilla`, { method: 'POST', headers: { cookie, origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify({ command, revision, operationId: id }) }), d = await r.json()
  assert.equal(r.status, expected, JSON.stringify(d)); if (r.ok) state = d
  return { id, revision, command, result: d }
}
await read()
const page = await fetch(`${base}/admin/productos`, { headers: { cookie } })
assert.equal(page.status, 200)
const html = await page.text()
assert.match(html, /STOCK Y PRECIO/); assert.match(html, /Fotos y publicación masiva/)
assert.doesNotMatch(html, /href="\/admin\/planilla"/)
const previousLink = await fetch(`${base}/admin/planilla`, { headers: { cookie } })
assert.match(await previousLink.text(), /(?:NEXT_REDIRECT|url=).*\/admin\/productos/)
assert.equal((await fetch(`${base}/api/admin/planilla`)).status, 401)
const created = await save({ type: 'product', data: { name: `PRUEBA INTEGRADA ${Date.now()}`, brand: 'Pruebas locales', category: 'Alimentos', description: 'Solo datos de validación local, nunca producción', image: '' } })
const productId = created.id
const createdVariant = await save({ type: 'variant', productId, data: { sku: `LOCAL-${Date.now()}`, label: 'Bolsa 10 kg', cost: 10000, markup: 35, kgMarkup: 60, rounding: 100, weightKg: 10 } })
const variantId = createdVariant.id
await save({ type: 'movement', variantId, kind: 'incoming', quantity: 3, reason: 'Entrega de prueba' })
await save({ type: 'loose_basis', productId, variantId })
const opening = await save({ type: 'movement', variantId, kind: 'open', quantity: 1, reason: 'Apertura de prueba' })
await save(opening.command, opening.revision, opening.id)
assert.equal(state.variants.find(v => v.id === variantId).stock, 2)
assert.equal(state.products.find(p => p.id === productId).looseKg, 10)
const actual = await client.from('products').select('id,product_variants(id,package_price,inventory(quantity))').eq('id', productId).single()
assert.equal(actual.error, null); assert.equal(Number(actual.data.product_variants[0].inventory.quantity), 2)
assert.equal(Number(actual.data.product_variants[0].package_price), 13500)
await save({ type: 'order', variantId, mode: 'loose', quantity: 0.5, channel: 'local' })
assert.equal(state.products.find(p => p.id === productId).looseKg, 9.5)
const orders = await client.from('orders').select('id,total,payment_status,order_items(variant_id)').order('created_at', { ascending: false }).limit(1)
assert.equal(orders.error, null); assert.equal(Number(orders.data[0].total), 800); assert.equal(orders.data[0].payment_status, 'pending')
await save({ type: 'movement', variantId, kind: 'open', quantity: 99, reason: 'Debe fallar sin stock' }, state.revision, randomUUID(), 400)
await read(); assert.equal(state.variants.find(v => v.id === variantId).stock, 2)
await save({ type: 'variant', id: variantId, productId, data: { sku: state.variants.find(v => v.id === variantId).sku, label: 'Bolsa 10 kg', cost: 20000, markup: 35, kgMarkup: 60, rounding: 100, weightKg: 10 } })
const unchanged = await client.from('orders').select('total,payment_status').eq('id', orders.data[0].id).single()
assert.equal(Number(unchanged.data.total), 800); assert.equal(unchanged.data.payment_status, 'pending')
const priceData = { sku: state.variants.find(v => v.id === variantId).sku, label: 'Bolsa 10 kg', cost: 10000.5, markup: 35, kgMarkup: 60, rounding: 100, weightKg: 10 }
const oldRevision = state.revision
await save({type:'variant',id:variantId,productId,data:priceData})
assert.equal(state.variants.find(v=>v.id===variantId).actualPackagePrice,13600)
await save({type:'variant',id:variantId,productId,data:{...priceData,markup:50}},oldRevision,randomUUID(),409)
await read(); assert.equal(state.variants.find(v=>v.id===variantId).actualPackagePrice,13600)
await save({type:'variant',id:variantId,productId,data:{...priceData,markup:50}})
assert.equal(state.variants.find(v=>v.id===variantId).actualPackagePrice,15100)
await save({type:'variant',id:variantId,productId,data:{...priceData,cost:-1}},state.revision,randomUUID(),400)
await read(); assert.equal(state.variants.find(v=>v.id===variantId).actualPackagePrice,15100)
await save({type:'variant',id:variantId,productId,data:{...priceData,cost:20000}})
const edited = await fetch(`${base}/admin/productos/${productId}`, { headers: { cookie } })
assert.equal(edited.status, 200); assert.match(await edited.text(), /Bolsa 10 kg/)
const exported = await fetch(`${base}/api/admin/planilla?export=1`, { headers: { cookie } })
assert.equal(exported.status, 200)
const admin = createClient(status.API_URL, status.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const imagePath = `local-tests/${productId}.png`
const image = await admin.storage.from('product-images').upload(imagePath, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aOuoAAAAASUVORK5CYII=', 'base64'), { contentType: 'image/png', upsert: true })
assert.equal(image.error, null)
const pets = await admin.from('pet_types').select('id').eq('slug','perros').single()
assert.equal(pets.error,null)
const petLink = await admin.from('product_pet_types').insert({ product_id:productId,pet_type_id:pets.data.id }); assert.equal(petLink.error,null)
const photo = await admin.from('products').update({image_path:imagePath}).eq('id',productId); assert.equal(photo.error,null)
await read(); await save({type:'publish',productId,published:true})
const storefront = await fetch(`${base}/producto/producto-${productId}`)
assert.equal(storefront.status,200); assert.match(await storefront.text(),/PRUEBA INTEGRADA/)
const anon = createClient(status.API_URL,status.ANON_KEY,{auth:{persistSession:false}})
const checkout = await anon.rpc('create_public_order',{p_checkout_key:randomUUID(),p_customer:{name:'Prueba web local',phone:'0000000000'},p_delivery:{type:'retiro'},p_payment_method:'local',p_items:[{variantId,mode:'package',quantity:1}]})
assert.equal(checkout.error,null)
assert.equal(checkout.data.paymentStatus,'pending'); assert.equal(Number(checkout.data.total),27000)
await read(); assert.equal(state.variants.find(v=>v.id===variantId).stock,1)
const cancel = await client.rpc('update_order_status',{p_order_id:checkout.data.id,p_status:'cancelled'}); assert.equal(cancel.error,null)
await read(); assert.equal(state.variants.find(v=>v.id===variantId).stock,2)
console.log(JSON.stringify({ result: 'PASS', authenticatedPanel: true, sameCatalogTables: true, stockOpeningAndReplay: true, localSaleInRealOrders: true, paymentRemainsPending: true, existingProductEditor: true, excelDownload: true, actualStorefront:true,actualCheckoutAndCancellation:true, productId, variantId }))
// Keep the example explicitly archived in the LOCAL database for review.
await admin.from('products').update({ active: false, published: false }).eq('id', productId)
