import {it,expect} from 'vitest'
import ExcelJS from 'exceljs'
import fs from 'node:fs/promises'
import {readMonthlyWorkbook} from './monthly-xlsx'
import {calculator} from './formulas'

it.runIf(Boolean(process.env.OTTO_REFERENCE_XLSX))('compara cada hoja y resultado cacheado con el motor de la app sin modificar el original',async()=>{
 const bytes=new Uint8Array(await fs.readFile(process.env.OTTO_REFERENCE_XLSX!)),book=new ExcelJS.Workbook()
 await book.xlsx.load(bytes as unknown as Parameters<typeof book.xlsx.load>[0])
 const imported=await readMonthlyWorkbook(bytes),calc=calculator(imported),rows:unknown[]=[],mismatches:unknown[]=[]
 let checked=0,originalErrors=0,uncached=0
 const volatile:unknown[]=[],sourceErrors:unknown[]=[],withoutCache:unknown[]=[]
 for(const source of book.worksheets){const sheet=imported.find(s=>s.name===source.name);if(!sheet){expect(source.actualRowCount).toBe(0);continue}let formulas=0,matched=0,errors=0
  source.eachRow(row=>row.eachCell(cell=>{if(!cell.formula)return;formulas++;checked++;expect(sheet.document.cells[cell.address]?.value).toBe('='+cell.formula);const expected:unknown=cell.result instanceof Date?(cell.result.getTime()-Date.UTC(1899,11,30))/86400000:cell.result,actual=calc.value(source.name,cell.address)
   if(expected&&typeof expected==='object'&&'error'in expected){originalErrors++;errors++;sourceErrors.push({sheet:source.name,address:cell.address,error:expected.error,formula:cell.formula,appResult:actual});return}
   if(expected===undefined){uncached++;withoutCache.push({sheet:source.name,address:cell.address,formula:cell.formula,actual});return}
   if(/\b(TODAY|NOW)\s*\(/i.test(cell.formula)){volatile.push({sheet:source.name,address:cell.address,formula:cell.formula,actual});expect(typeof actual).toBe('number');return}
   const same=typeof expected==='number'&&typeof actual==='number'?Math.abs(expected-actual)<=0.011:expected===actual||expected===''&&actual===null
   if(same)matched++;else mismatches.push({sheet:source.name,address:cell.address,formula:cell.formula,expected,actual})
  }))
  rows.push({name:source.name,formulas,matched,originalErrors:errors})
 }
 const report={sheets:imported.length,formulas:checked,originalErrors,uncached,mismatches:mismatches.length,details:mismatches,volatile,withoutCache,sourceErrors,perSheet:rows}
 await fs.mkdir('.local-planilla/review',{recursive:true});await fs.writeFile('.local-planilla/review/excel-audit.json',JSON.stringify(report,null,2))
 expect(imported.length).toBe(book.worksheets.filter(s=>s.actualRowCount>0).length);expect(mismatches).toEqual([])
},60000)
