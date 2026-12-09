import {expect,it,vi,afterEach} from 'vitest'
import {StockEditor,stockValue,cellCommands} from './stock-editor'
import {DocumentEditor} from './document-editor'
import {applyCommand,emptySheet,type SheetState} from './model'
import {blankDocument,type MonthlySheet} from './monthly'
afterEach(()=>vi.useRealTimers())
function stock():SheetState {const s=emptySheet();s.products.push({id:'product-01',name:'Alimento',brand:'',category:'',description:'',image:'',published:false,archived:false,looseKg:0,looseBasis:'variant-01',actualLoosePrice:0});s.variants.push({id:'variant-01',productId:'product-01',sku:'TEST',label:'Bolsa 10kg',cost:10000,markup:35,kgMarkup:60,rounding:100,weightKg:10,stock:3,incoming:3,sold:0,opened:0,actualPackagePrice:13500,actualKgPrice:1600});return s}
function transport(initial=stock()){let data=structuredClone(initial);const calls:unknown[]=[];const operations=new Set<string>();return {calls,get:()=>data,set:(s:SheetState)=>{data=s},load:async()=>structuredClone(data),send:async(batch:{commands:Parameters<typeof applyCommand>[1][];revision:number;operationId:string})=>{calls.push(batch);if(operations.has(batch.operationId))return structuredClone(data);if(batch.revision!==data.revision)throw Error('Los datos cambiaron en otra ventana');let next=data;for(const [i,c]of batch.commands.entries())next=applyCommand(next,c,`${batch.operationId}-${i}`,next.revision);data=next;operations.add(batch.operationId);return structuredClone(data)}}}
async function settle(e:StockEditor){await vi.waitFor(()=>expect(e.getSnapshot().pending).toBe(0))}
it('edita el mismo precio por kilo visible, no el cero del saldo de suelto',()=>{expect(stockValue(stock(),'variant-01',8)).toBe(1600);expect(stockValue(stock(),'variant-01',4)).toBe(3500);const commands=cellCommands(stock(),{variantId:'variant-01',column:4,before:3500,value:'4000'});expect(commands[0]).toMatchObject({data:{markup:40}})})
it('conserva un recargo en pesos y deshace/rehace con la precisión decimal del servidor',async()=>{
 const s=stock();s.variants[0].cost=64510;const t=transport(s),e=new StockEditor(s,{...t,send:async batch=>{const result=await t.send(batch);for(const v of result.variants){v.markup=Number(v.markup.toFixed(10));v.kgMarkup=Number(v.kgMarkup.toFixed(10))}t.set(result);return structuredClone(result)}})
 e.commit({variantId:'variant-01',column:4,before:22578.5,value:23000});await settle(e)
 expect(stockValue(t.get(),'variant-01',4)).toBe(23000);expect(stockValue(t.get(),'variant-01',5)).toBe(87600)
 await e.undo();expect(e.getSnapshot().error).toBe('');expect(stockValue(t.get(),'variant-01',4)).toBe(22578.5)
 await e.redo();expect(e.getSnapshot().error).toBe('');expect(stockValue(t.get(),'variant-01',4)).toBe(23000)
})
it('recupera ediciones pendientes sin sobrescribir ventas posteriores',async()=>{
 const t=transport(),failed=new StockEditor(stock(),{...t,send:async()=>{throw Error('Sin conexión')}})
 failed.commit({variantId:'variant-01',column:1,before:3,value:5});await vi.waitFor(()=>expect(failed.getSnapshot().error).toBeTruthy())
 const queue=failed.getRecovery(),fresh=new StockEditor(stock(),t);fresh.restore(queue);await fresh.retry();await settle(fresh);expect(t.get().variants[0].stock).toBe(5)
 const sold=structuredClone(t.get());sold.variants[0].stock=4;sold.revision++;t.set(sold)
 const conflict=new StockEditor(sold,t),other=structuredClone(queue);other[0].batch!.operationId=crypto.randomUUID();conflict.restore(other);await conflict.retry();expect(conflict.getSnapshot().error).toContain('No se sobrescribió');expect(t.get().variants[0].stock).toBe(4)
})
it('encola dos celdas sin bloquearlas y mantiene Ctrl+Z/rehacer tras guardar',async()=>{
 const t=transport(),e=new StockEditor(stock(),t)
 e.commit({variantId:'variant-01',column:2,before:10000,value:'12000'})
 e.commit({variantId:'variant-01',column:5,before:16200,value:'17000'})
 expect(stockValue(e.getSnapshot().data,'variant-01',5)).toBe(17000)
 await settle(e);expect(stockValue(t.get(),'variant-01',5)).toBe(17000)
 await e.undo();expect(stockValue(t.get(),'variant-01',5)).toBe(16200)
 await e.undo();expect(stockValue(t.get(),'variant-01',2)).toBe(10000);expect(stockValue(t.get(),'variant-01',5)).toBe(13500)
 await e.redo();expect(stockValue(t.get(),'variant-01',2)).toBe(12000)
})
it('no deshace una venta que modificó el stock después de una edición',async()=>{
 const t=transport(),e=new StockEditor(stock(),t);e.commit({variantId:'variant-01',column:1,before:3,value:5});await settle(e)
 const s=structuredClone(t.get());s.variants[0].stock=4;s.revision++;t.set(s)
 await e.undo();expect(t.get().variants[0].stock).toBe(4);expect(e.getSnapshot().error).toContain('No se deshizo')
})
it('un reintento de red no duplica la edición y no permite deshacer ventas posteriores',async()=>{
 const t=transport();let loseResponse=true;const e=new StockEditor(stock(),{...t,send:async b=>{const result=await t.send(b);if(loseResponse){loseResponse=false;throw Error('Sin conexión')}return result}})
 e.commit({variantId:'variant-01',column:1,before:3,value:5});await vi.waitFor(()=>expect(e.getSnapshot().error).toBeTruthy())
 const s=structuredClone(t.get());s.variants[0].stock=4;s.revision++;t.set(s)
 await e.retry();expect(t.get().variants[0].stock).toBe(4);expect(e.getSnapshot().pending).toBe(0)
 await e.undo();expect(t.get().variants[0].stock).toBe(4);expect(e.getSnapshot().error).toContain('No se deshizo')
})
function monthly():MonthlySheet{return {id:'sheet',name:'MES',revision:1,document:blankDocument()}}
it('explica el corte de conexión en español y conserva el pendiente para reintentar',async()=>{
 vi.useFakeTimers();let offline=true;const e=new DocumentEditor(monthly(),async r=>{if(offline)throw new TypeError('Failed to fetch');return {...r,revision:r.revision+1}}),doc=blankDocument();doc.cells.A1={value:12345};e.change(doc);await e.flush();expect(e.getSnapshot().error).toContain('Sin conexión');expect(e.getSnapshot().pending).toBe(true);offline=false;await e.retry();expect(e.getSnapshot().error).toBe('');expect(e.getSnapshot().sheet.document.cells.A1.value).toBe(12345)
})
it('resuelve un conflicto cargando la última versión, sin reintentar una petición obsoleta',async()=>{
 vi.useFakeTimers();const e=new DocumentEditor(monthly(),async()=>{throw Error('Otra ventana')});const edited=blankDocument();edited.cells.A1={value:1};e.change(edited);await e.flush()
 const latest=monthly();latest.revision=3;latest.document.cells.A1={value:99};e.discard(latest)
 expect(e.getSnapshot()).toMatchObject({pending:false,error:'',canUndo:false});expect(e.getSnapshot().sheet.document.cells.A1.value).toBe(99)
})
it('guarda una hoja, conserva historial y compara JSONB sin importar el orden de claves',async()=>{
 vi.useFakeTimers();let saved=monthly();let calls=0
 const e=new DocumentEditor(saved,async r=>{calls++;saved={...r,revision:r.revision+1,document:{merges:r.document.merges,widths:r.document.widths,cells:r.document.cells,cols:r.document.cols,rows:r.document.rows,version:1}};return saved})
 const doc=blankDocument();doc.cells.A1={value:25};e.change(doc);await e.flush();expect(calls).toBe(1);expect(e.getSnapshot().pending).toBe(false)
 e.undo();await e.flush();expect(saved.document.cells.A1).toBeUndefined();expect(e.getSnapshot().canRedo).toBe(true)
 e.redo();await e.flush();expect(saved.document.cells.A1.value).toBe(25)
})
it('una edición hecha durante un guardado no se pierde al recibir la respuesta anterior',async()=>{
 vi.useFakeTimers();let resolve!:(s:MonthlySheet)=>void,first=true,saved=monthly()
 const e=new DocumentEditor(saved,async r=>{if(first){first=false;return new Promise<MonthlySheet>(done=>{resolve=done})}saved={...r,revision:r.revision+1};return saved})
 const a=blankDocument();a.cells.A1={value:1};e.change(a);const flight=e.flush()
 const b=structuredClone(a);b.cells.A2={value:2};e.change(b)
 resolve({...monthly(),document:a,revision:2});await flight
 expect(saved.document.cells.A2.value).toBe(2);expect(saved.revision).toBe(3);expect(e.getSnapshot().pending).toBe(false)
})
it('permite deshacer mientras se guarda sin volver a aplicar el valor deshecho',async()=>{
 vi.useFakeTimers();let resolve!:(s:MonthlySheet)=>void,first=true,saved=monthly()
 const e=new DocumentEditor(saved,async r=>{if(first){first=false;return new Promise<MonthlySheet>(done=>{resolve=done})}saved={...r,revision:r.revision+1};return saved})
 const doc=blankDocument();doc.cells.A1={value:10};e.change(doc);const flight=e.flush();e.undo();resolve({...monthly(),document:doc,revision:2});await flight
 expect(saved.document.cells.A1).toBeUndefined();expect(e.getSnapshot().pending).toBe(false)
})
it('al reintentar una hoja no sobrescribe una edición externa posterior al guardado sin respuesta',async()=>{
 vi.useFakeTimers();let fail=true;const original=monthly(),edited=blankDocument();edited.cells.A1={value:10}
 const e=new DocumentEditor(original,async r=>{if(fail){fail=false;throw Error('Sin conexión')}return {...r,revision:3,document:{...r.document,cells:{A1:{value:99}}}}})
 e.change(edited);await e.flush();await e.retry();expect(e.getSnapshot().error).toContain('otra ventana');expect(e.getSnapshot().sheet.document.cells.A1.value).toBe(10)
})
