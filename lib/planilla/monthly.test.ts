import {expect,it} from 'vitest'
import {blankDocument,documentSchema,monthTemplate,pasteCells,parseCellInput} from './monthly'
import {calculator,displayCell,formulaErrors} from './formulas'

it('crea un mes vacío con la distribución de ventas, gastos, compras y fechas',()=>{
 const doc=monthTemplate(2026,12),calc=calculator([{name:'DICIEMBRE',document:doc}])
 expect(doc.cells.A1.value).toBe('VENTAS DICIEMBRE 26')
 expect(calc.value('DICIEMBRE','E4')).toBe(0)
 expect(calc.value('DICIEMBRE','E11')).toBe('')
 expect(displayCell(calc.value('DICIEMBRE','E27'),doc.cells.E27.style?.format)).toContain('diciembre')
 expect(doc.cells.G7.value).toBe('')
 expect(formulaErrors(doc)).toEqual([])
})
it('editar ventas o gastos recalcula totales, renta y reposición sin conservar resultados viejos',()=>{
 const document=monthTemplate(2026,11)
 document.cells.A7.value=1000;document.cells.B7.value=200;document.cells.G7.value=100;document.cells.E15.value=1
 let calc=calculator([{name:'NOV',document}])
 expect(calc.value('NOV','E4')).toBe(1200)
 expect(calc.value('NOV','F1')).toBe(224)
 document.cells.A7.value=2000;calc=calculator([{name:'NOV',document}])
 expect(calc.value('NOV','E4')).toBe(2200)
 expect(calc.value('NOV','F1')).toBe(474)
 expect(calc.value('NOV','E11')).toBe(2200)
})
it('conserva cero, importes negativos, decimales y pegados rectangulares sin mutar el origen',()=>{
 const before=blankDocument(),after=pasteCells(before,'B7','0\t1.234,50\n-50\t=SUM(B7:C7)')
 expect(after.cells.B7.value).toBe(0);expect(after.cells.C7.value).toBe(1234.5);expect(after.cells.B8.value).toBe(-50)
 expect(calculator([{name:'s',document:after}]).value('s','C8')).toBe(1234.5)
 expect(before.cells).toEqual({})
 expect(parseCellInput("'=SUM(A1:A2)")).toBe("'=SUM(A1:A2)")
 expect(()=>pasteCells(before,'L150','1\t2')).toThrow()
})
it('expone división por cero, ciclos y funciones externas; nunca ejecuta fórmulas como código',()=>{
 const document=blankDocument();document.cells={A1:{value:'=1/0'},A2:{value:'=A3+1'},A3:{value:'=A2+1'},A4:{value:'=WEBSERVICE("https://example.com")'},A5:{value:'=SUM(A1:A2)'}}
 const calc=calculator([{name:'s',document}])
 expect(calc.value('s','A1')).toMatch(/^#/)
 expect(calc.value('s','A2')).toMatch(/^#/)
 expect(calc.value('s','A4')).toBe('#NO_COMPATIBLE!')
 expect(calc.value('s','A5')).toMatch(/^#/)
})
it('permite referencias a otra hoja y señala referencias inexistentes',()=>{
 const a=blankDocument(),b=blankDocument();a.cells.A1={value:10};b.cells.A1={value:"='Mes anterior'!A1*2"};b.cells.A2={value:"='No existe'!A1"}
 const calc=calculator([{name:'Mes anterior',document:a},{name:'Mes nuevo',document:b}])
 expect(calc.value('Mes nuevo','A1')).toBe(20);expect(calc.value('Mes nuevo','A2')).toMatch(/^#/)
})
it('rechaza estilos ejecutables, combinaciones superpuestas y celdas fuera de rango',()=>{
 const document=blankDocument();document.cells.Z9999={value:1}
 expect(documentSchema.safeParse(document).success).toBe(false)
 document.cells={A1:{value:'texto',style:{fill:'url(script)'}}}
 expect(documentSchema.safeParse(document).success).toBe(false)
 document.cells={};document.merges=['A1:B2','B2:C3']
 expect(documentSchema.safeParse(document).success).toBe(false)
})
it('acepta funciones habituales en español y conserva texto literal sin ejecutarlo',()=>{
 const document=blankDocument();document.cells={A1:{value:'=SUMA(1;2;3)'},A2:{value:'=SI(A1=6;"sí";"no")'},A3:{value:"'=1/0"},A4:{value:'=SI.ERROR(1/0;0)'},A5:{value:'=SUMA(1,5;2)'}}
 const calc=calculator([{name:'s',document}]);expect(calc.value('s','A1')).toBe(6);expect(calc.value('s','A2')).toBe('sí');expect(calc.value('s','A3')).toBe("'=1/0");expect(calc.value('s','A4')).toBe(0);expect(calc.value('s','A5')).toBe(3.5)
})
