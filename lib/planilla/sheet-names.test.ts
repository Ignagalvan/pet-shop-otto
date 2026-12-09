import {expect,it} from 'vitest'
import {availableSheetName,validSheetName,sheetSaveError} from './sheet-names'
it('crea nombres disponibles sin pisar meses ni copias existentes',()=>{
 expect(availableSheetName('DICIEMBRE',['DICIEMBRE','diciembre (2)'])).toBe('DICIEMBRE (3)')
 expect(availableSheetName('A'.repeat(31),['A'.repeat(31)])).toHaveLength(31)
 expect(availableSheetName('Hoja',[])).toBe('Hoja')
 expect(availableSheetName('STOCK Y PRECIO',[])).toBe('STOCK Y PRECIO (2)')
})
it('explica nombres repetidos sin exponer errores internos ni perder ediciones',()=>{
 expect(sheetSaveError({message:'duplicate key value violates unique constraint "admin_sheets_name_unique"'})).toContain('No se perdió tu edición')
 expect(validSheetName('ENERO 27')).toBe(true)
 for(const name of ['','STOCK Y PRECIO','enero/27','a'.repeat(32)])expect(validSheetName(name)).toBe(false)
})
