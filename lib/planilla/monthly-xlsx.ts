import ExcelJS from 'exceljs'
import {documentSchema,cellAddress,coordinates,type SheetDocument,type SheetCell,type MonthlySheet} from './monthly'
import {calculator,blockedFormula,normalizeFormula} from './formulas'
const theme=['FFFFFF','000000','E8E8E8','0E2841','145F82','E87331','186C24','0F9ED5','A02B93','4EA72E']
function importedLocks(workbook:ExcelJS.Workbook,sheetName:string,rows:number,cols:number){
 const result=new Set<string>()
 for(const named of workbook.definedNames.model.filter(n=>/^_OTTO_MANUAL_LOCKS_V1_\d+$/.test(n.name)))for(const range of named.ranges){
  const match=/^(?:'((?:[^']|'')+)'|([^!]+))!(\$?[A-Z]{1,2}\$?\d+)(?::(\$?[A-Z]{1,2}\$?\d+))?$/.exec(range)
  if(!match||(match[1]?.replaceAll("''","'")??match[2])!==sheetName)continue
  const a=coordinates(match[3]),b=coordinates(match[4]??match[3]);if(a.row>b.row||a.col>b.col||b.row>rows||b.col>cols)throw Error('La protección del archivo contiene un rango inválido.')
  if((b.row-a.row+1)*(b.col-a.col+1)>15000)throw Error('El rango protegido supera las 15.000 celdas.')
  for(let r=a.row;r<=b.row;r++)for(let c=a.col;c<=b.col;c++){result.add(cellAddress(r,c));if(result.size>15000)throw Error('La protección supera las 15.000 celdas.')}
 }
 return result
}
function color(value:(Partial<ExcelJS.Color>&{tint?:number})|undefined){if(!value)return undefined;const hex=value.argb?.slice(-6)??(value.theme!==undefined?theme[value.theme]:undefined);if(!hex||!/^[a-f0-9]{6}$/i.test(hex))return undefined;const tint=value.tint??0;return '#'+[0,2,4].map(i=>{const n=parseInt(hex.slice(i,i+2),16);return Math.round(tint<0?n*(1+tint):n+(255-n)*tint).toString(16).padStart(2,'0')}).join('')}
export async function readMonthlyWorkbook(bytes:Uint8Array){
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(bytes as unknown as Parameters<typeof workbook.xlsx.load>[0])
  const sheets:{name:string;document:SheetDocument}[]=[]
  for(const sheet of workbook.worksheets){
    if(!sheet.rowCount&&!sheet.columnCount)continue
    if(sheet.rowCount>1000||sheet.columnCount>40)throw Error(`La hoja «${sheet.name}» supera las 1000 filas o 40 columnas admitidas. No se recortó ni importó el archivo.`)
    const doc:SheetDocument={version:1,rows:Math.max(150,Math.min(1000,sheet.rowCount)),cols:Math.max(12,Math.min(40,sheet.columnCount)),cells:{},widths:[],merges:[]}
    const locks=importedLocks(workbook,sheet.name,doc.rows,doc.cols)
    for(let c=1;c<=doc.cols;c++)doc.widths.push(Math.min(600,Math.max(40,(sheet.getColumn(c).width??14)*7+5)))
    sheet.eachRow({includeEmpty:false},row=>{if(row.number>doc.rows)return;row.eachCell({includeEmpty:true},cell=>{
      if(Number(cell.col)>doc.cols||cell.isMerged&&cell.master.address!==cell.address)return
      const style:NonNullable<SheetCell['style']>={}
      if(cell.font?.color)style.color=color(cell.font.color)
      if(cell.font?.bold)style.bold=true;if(cell.font?.italic)style.italic=true;if(cell.font?.size)style.size=Math.min(48,Math.max(8,cell.font.size))
      const fill=cell.fill;if(fill?.type==='pattern'&&fill.pattern==='solid')style.fill=color(fill.fgColor)
      if(['left','center','right'].includes(cell.alignment?.horizontal??''))style.align=cell.alignment!.horizontal as 'left'|'center'|'right'
      if(cell.numFmt)style.format=cell.numFmt;if(cell.alignment?.wrapText)style.wrap=true
      let value:SheetCell['value']=''
      if(cell.formula)value='='+cell.formula
      else if(cell.value instanceof Date)value=(cell.value.getTime()-Date.UTC(1899,11,30))/86400000
      else if(typeof cell.value==='number'||typeof cell.value==='boolean'||typeof cell.value==='string')value=typeof cell.value==='string'&&cell.value.startsWith('=')?"'"+cell.value:cell.value
      else if(cell.value&&typeof cell.value==='object'&&'error' in cell.value)value=cell.value.error
      else if(cell.value)value=cell.text
      if(value!==''||Object.keys(style).length||locks.has(cell.address)||cell.protection?.locked===true)doc.cells[cell.address]={value,style,...(locks.has(cell.address)||cell.protection?.locked===true?{locked:true}:{})}
    })})
    doc.merges=sheet.model.merges.filter(range=>{const end=range.split(':').at(-1)!;return /^[A-Z]{1,2}\d+$/.test(end)}).slice(0,100)
    for(const address of locks)doc.cells[address]={...doc.cells[address],value:doc.cells[address]?.value??'',locked:true}
    sheets.push({name:sheet.name,document:documentSchema.parse(doc)})
  }
  if(!sheets.length)throw Error('El archivo no contiene hojas con celdas para importar')
  return sheets
}
export async function exportMonthlyWorkbook(sheets:MonthlySheet[],workbook=new ExcelJS.Workbook(),context:Pick<MonthlySheet,'name'|'document'>[]=[]){
  const calc=calculator([...context,...sheets])
  for(const source of sheets){const sheet=workbook.addWorksheet(source.name);source.document.widths.forEach((w,i)=>sheet.getColumn(i+1).width=(w-5)/7)
    for(const [address,data]of Object.entries(source.document.cells)){
      const cell=sheet.getCell(address),style=data.style
      if(data.locked!==undefined)cell.protection={locked:data.locked}
      // Excel's default is locked=true, which ExcelJS omits when serializing.
      // App-owned named ranges preserve the explicit choice without hiding formulas
      // or imposing a password/protected sheet on the downloaded copy.
      if(data.locked)workbook.definedNames.add(`'${source.name.replaceAll("'","''")}'!${address}`,`_OTTO_MANUAL_LOCKS_V1_${sheet.id}`)
      if(typeof data.value==='string'&&data.value.startsWith('=')&&blockedFormula(data.value))cell.value="'"+data.value
      else if(typeof data.value==='string'&&data.value.startsWith('=')){const result=calc.value(source.name,address);cell.value={formula:normalizeFormula(data.value.slice(1)),...(typeof result==='number'||typeof result==='boolean'||typeof result==='string'&&!result.startsWith('#')?{result}:{})}}
      else cell.value=data.value
      cell.font={name:'Aptos Narrow',size:style?.size??11,bold:style?.bold,italic:style?.italic,...(style?.color?{color:{argb:'FF'+style.color.slice(1)}}:{})}
      if(style?.fill)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF'+style.fill.slice(1)}}
      if(style?.format)cell.numFmt=style.format
      cell.alignment={horizontal:style?.align,vertical:'middle',wrapText:style?.wrap}
      cell.border={top:{style:'thin',color:{argb:'FFBBBBBB'}},bottom:{style:'thin',color:{argb:'FFBBBBBB'}},left:{style:'thin',color:{argb:'FFBBBBBB'}},right:{style:'thin',color:{argb:'FFBBBBBB'}}}
    }
    source.document.merges.forEach(range=>sheet.mergeCells(range))
  }
  return workbook.xlsx.writeBuffer()
}
