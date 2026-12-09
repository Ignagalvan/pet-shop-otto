import {it,expect} from 'vitest'
import {blankDocument,pasteCells,documentSchema} from './monthly'
import {protectCells,editCellValue,selectedAddresses,assertProtectedValues,stockCellKey} from './cell-protection'
import {calculator} from './formulas'
import {exportMonthlyWorkbook,readMonthlyWorkbook} from './monthly-xlsx'
it('bloquea y desbloquea rangos sin perder fórmulas, valores ni estilos',()=>{
 const doc=blankDocument();doc.cells.A1={value:'=B1*2',style:{fill:'#ffffff'}};doc.cells.B1={value:3}
 const locked=protectCells(doc,'B2:A1',true)
 expect(selectedAddresses('B2:A1',150,12)).toEqual(['A1','B1','A2','B2'])
 expect(locked.cells.A1).toEqual({...doc.cells.A1,locked:true});expect(doc.cells.A1.locked).toBeUndefined()
 expect(()=>editCellValue(locked,'A1',10)).toThrow(/bloqueada/)
 const unlocked=protectCells(locked,'A1',false);expect(editCellValue(unlocked,'A1',10).cells.A1.value).toBe(10)
 expect(documentSchema.parse(locked).cells.A1.locked).toBe(true)
})
it('rechaza todo un pegado si incluye una celda bloqueada y no altera su origen',()=>{
 const doc=protectCells(blankDocument(),'B1',true)
 expect(()=>pasteCells(doc,'A1','1\t2')).toThrow(/B1.*bloqueada/);expect(doc.cells.A1).toBeUndefined()
})
it('una fórmula bloqueada recalcula al cambiar una dependencia editable',()=>{
 let doc=blankDocument();doc.cells.A1={value:'=B1*2',locked:true};doc.cells.B1={value:3}
 const before=doc;doc=editCellValue(doc,'B1',4);assertProtectedValues(before,doc)
 expect(calculator([{name:'s',document:doc}]).value('s','A1')).toBe(8)
 expect(()=>assertProtectedValues(before,{...doc,cells:{...doc.cells,A1:{value:99,locked:true}}})).toThrow(/bloqueada/)
})
it('protege el ancla de una combinación y valida límites',()=>{
 const doc=blankDocument();doc.merges=['A1:C2'];expect(protectCells(doc,'C2',true).cells.A1.locked).toBe(true)
 expect(()=>selectedAddresses('M1',150,12)).toThrow();expect(()=>selectedAddresses('A1:C2:D3',150,12)).toThrow()
 expect(stockCellKey('v1',2)).toBe('v1:2')
})
it('conserva las marcas de protección al exportar e importar XLSX',async()=>{
 const doc=blankDocument();doc.cells.A1={value:'=B1*2',locked:true};doc.cells.B1={value:3,locked:false}
 const bytes=await exportMonthlyWorkbook([{id:'test',name:'Prueba',revision:1,document:doc}])
 const imported=await readMonthlyWorkbook(new Uint8Array(bytes))
 expect(imported[0].document.cells.A1.locked).toBe(true)
 expect(imported[0].document.cells.B1.locked).not.toBe(true)
 expect(calculator(imported).value('Prueba','A1')).toBe(6)
})
