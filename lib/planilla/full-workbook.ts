import ExcelJS from 'exceljs'
import {exportWorkbook} from './import'
import {exportMonthlyWorkbook} from './monthly-xlsx'
import type {SheetState} from './model'
import type {MonthlySheet} from './monthly'
import {availableSheetName} from './sheet-names'

export async function exportFullWorkbook(state:SheetState,sheets:MonthlySheet[]){
 const workbook=new ExcelJS.Workbook()
 await workbook.xlsx.load(await exportWorkbook(state) as unknown as Parameters<typeof workbook.xlsx.load>[0])
 // The application's notes must not replace a user's own LEEME sheet.
 const notes=workbook.getWorksheet('LEEME')!
 notes.name=availableSheetName('LEEME',sheets.map(s=>s.name))
 workbook.calcProperties.fullCalcOnLoad=true
 return exportMonthlyWorkbook(sheets,workbook)
}
