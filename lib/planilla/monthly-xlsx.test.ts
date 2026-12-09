import {it,expect} from 'vitest'
import ExcelJS from 'exceljs'
import {readMonthlyWorkbook,exportMonthlyWorkbook} from './monthly-xlsx'
import {monthTemplate} from './monthly'
import {calculator} from './formulas'
import fs from 'node:fs/promises'
it('trae hojas con nombres libres y una copia de stock, sin asumir que son ventas ni cambiar inventario',async()=>{
 const workbook=new ExcelJS.Workbook();workbook.addWorksheet('MI PLANILLA').getCell('B2').value=123;workbook.addWorksheet('STOCK Y PRECIO').getCell('A1').value='Stock del archivo'
 const imported=await readMonthlyWorkbook(new Uint8Array(await workbook.xlsx.writeBuffer()))
 expect(imported.map(s=>s.name)).toEqual(['MI PLANILLA','STOCK Y PRECIO']);expect(imported[0].document.cells.B2.value).toBe(123)
})
it('no recorta archivos que exceden el tamaño admitido',async()=>{
 const workbook=new ExcelJS.Workbook();workbook.addWorksheet('GRANDE').getCell('A1001').value=5
 await expect(readMonthlyWorkbook(new Uint8Array(await workbook.xlsx.writeBuffer()))).rejects.toThrow('No se recortó')
})
it('exporta/importa fórmulas, colores, celdas combinadas y fecha sin perder edición',async()=>{
 const document=monthTemplate(2026,12);document.cells.A7.value=2500;document.cells.G7.value=100
 document.cells.J10={value:'=WEBSERVICE("https://example.com")'}
 const bytes=await exportMonthlyWorkbook([{id:'s',name:'GASTOS VENTAS DICIEMBRE 26',revision:1,document}])
 const imported=await readMonthlyWorkbook(new Uint8Array(bytes)),sheet=imported[0]
 expect(sheet.document.cells.A7.value).toBe(2500)
 expect(sheet.document.cells.A1.style?.fill).toBe('#dae9f8')
 expect(sheet.document.merges).toContain('A1:E2')
 expect(sheet.document.cells.A4.value).toBe('=SUM(A7:A150)')
 expect(calculator([sheet]).value(sheet.name,'E4')).toBe(2500)
 const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(bytes)
 expect(workbook.worksheets[0].getCell('J10').formula).toBeUndefined()
})
it.runIf(process.env.OTTO_REFERENCE_CHECK==='1')('reconcilia octubre original con los totales de ventas y gastos del archivo del cliente',async()=>{
 const source=JSON.parse(await fs.readFile('.local-planilla/monthly-reference-preview.json','utf8')),calc=calculator([source])
 for(const [address,expected] of Object.entries({E4:9699806,E5:3094256.43,F1:2339894,G6:754362.43,H1:6605549.57,H5:6396653.84,E11:359252.0740740741}))expect(calc.value(source.name,address)).toBeCloseTo(expected,2)
 if(process.env.OTTO_REFERENCE_XLSX){const imported=await readMonthlyWorkbook(new Uint8Array(await fs.readFile(process.env.OTTO_REFERENCE_XLSX)));expect(imported.some(s=>s.name==='STOCK Y PRECIO')).toBe(true);expect(imported.some(s=>s.name==='GASTOS VENTAS OCTUBRE 26')).toBe(true)}
})
