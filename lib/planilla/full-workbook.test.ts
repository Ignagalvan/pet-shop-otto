import {it,expect} from 'vitest'
import ExcelJS from 'exceljs'
import {exportFullWorkbook} from './full-workbook'
import {emptySheet} from './model'
import {monthTemplate} from './monthly'
it('descarga stock y todas las hojas juntas sin pisar LEEME del usuario',async()=>{
 const document=monthTemplate(2026,12);document.cells.A7.value=2500
 const bytes=await exportFullWorkbook(emptySheet(),[{id:'1',name:'DICIEMBRE',revision:1,document},{id:'2',name:'LEEME',revision:1,document}])
 const book=new ExcelJS.Workbook();await book.xlsx.load(bytes)
 expect(book.worksheets.map(s=>s.name)).toEqual(['STOCK Y PRECIO','LEEME (2)','DICIEMBRE','LEEME'])
 expect(book.getWorksheet('DICIEMBRE')!.getCell('E4').result).toBe(2500)
 expect(book.getWorksheet('LEEME')!.getCell('A7').value).toBe(2500)
})
