import fs from 'node:fs/promises'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
const path=new URL('../outputs/otto-propuesta-entrega.html',import.meta.url),html=await fs.readFile(path,'utf8')
const core=html.match(/<script id="otto-core">([\s\S]*?)<\/script>/)[1],sandbox={crypto:{randomUUID}};vm.createContext(sandbox);vm.runInContext(core,sandbox);const c=sandbox.OttoDemoCore,s=c.seed()
assert.ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|https?:\/\//.test(html),'La demo no se conecta a servicios externos')
assert.equal(c.valid(s),s)
assert.equal(s.variants[0].price,87100)
assert.equal(c.open(s,'v1',1),10);assert.equal(s.variants[0].stock,2);assert.equal(s.products[0].loose,13.5)
assert.throws(()=>c.open(s,'v1',9),/suficientes/)
c.receive(s,'v1',2,70000);assert.equal(s.variants[0].stock,4);assert.equal(s.variants[0].price,94500)
const before=JSON.stringify(s);assert.throws(()=>c.sell(s,[{variant:'v1',mode:'bag',qty:2},{variant:'v1',mode:'bag',qty:3}],'Efectivo',false),/alcanza/);assert.equal(JSON.stringify(s),before)
const order=c.sell(s,[{variant:'v1',mode:'bag',qty:1},{variant:'v1',mode:'loose',qty:.25}],'Efectivo',false);assert.equal(order.paid,false);assert.equal(s.variants[0].stock,3);assert.equal(s.products[0].loose,13.25)
assert.equal(order.total,97300);assert.equal(c.ledger(s,'2026-12')[0].auto,true)
c.edit(s,'v1','cost',64510);assert.equal(s.variants[0].price,87100);c.edit(s,'v1','price',88000);assert.equal(s.variants[0].price,88000);c.edit(s,'v1','margin',40);assert.equal(s.variants[0].price,90400)
assert.throws(()=>c.edit(s,'v1','stock',1.5),/entero/)
assert.throws(()=>c.sell(s,[{variant:'v1',mode:'loose',qty:.0005}],'Efectivo',true),/gramos/)
assert.throws(()=>c.sell(s,[{variant:'v1',mode:'loose',qty:100}],'Efectivo',true),/kilos/)
const p=c.addProduct(s,{name:'Nuevo alimento',brand:'Prueba',weight:5,stock:2,cost:10000.25,margin:35});assert.equal(c.variant(s,p.basis).price,13600)
assert.equal(c.valid(c.clone(s)).orders.length,1)
console.log(JSON.stringify({result:'PASS',selfContained:true,fictitiousOnly:true,bagOpening:true,incoming:true,priceCalculation:true,bagAndLooseSale:true,oversellingRejected:true,monthlyEntries:true,newProduct:true,backupSchema:true}))
