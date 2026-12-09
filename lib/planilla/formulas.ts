import FormulaParser from 'fast-formula-parser'
import {cellAddress,coordinates,type MonthlySheet,type SheetDocument} from './monthly'
type Value=string|number|boolean|null
export function blockedFormula(raw:string){return raw.length>2000||/\b(?:WEBSERVICE|HYPERLINK|RTD|DDE|IMPORT\w*|INDIRECT|OFFSET)\s*\(|[\[\]|]/i.test(raw)}
export function normalizeFormula(raw:string){
  const names:Record<string,string>={SUMA:'SUM',PROMEDIO:'AVERAGE',SI:'IF',FECHA:'DATE','AÑO':'YEAR',MES:'MONTH',DIA:'DAY',HOY:'TODAY',REDONDEAR:'ROUND',CONTAR:'COUNT',CONTARA:'COUNTA','SI.ERROR':'IFERROR'}
  const localized=/\b(?:SUMA|PROMEDIO|SI|FECHA|AÑO|MES|DIA|HOY|REDONDEAR|CONTAR|CONTARA|SI\.ERROR)\s*\(/i.test(raw)
  return raw.split(/("(?:[^"]|"")*")/).map((part,index)=>index%2?part:part.replace(/\b(SI\.ERROR|SUMA|PROMEDIO|SI|FECHA|AÑO|MES|DIA|HOY|REDONDEAR|CONTARA|CONTAR)(?=\s*\()/gi,name=>names[name.toUpperCase()]).replace(localized?/(\d),(?=\d)/g:/$^/g,'$1.').replaceAll(';',',')).join('')
}
// Formula text is parsed, never executed as JavaScript. Workbook/network functions
// are denied. Depth/range budgets stop cycles and accidentally unbounded references.
export function calculator(sheets:Pick<MonthlySheet,'name'|'document'>[]){
  const cache=new Map<string,Value>(),active=new Set<string>()
  function value(sheetName:string,address:string):Value{
    const key=`${sheetName}!${address}`
    if(cache.has(key))return cache.get(key)!
    const sheet=sheets.find(s=>s.name.toUpperCase()===sheetName.toUpperCase())
    if(!sheet)return '#REF!'
    const p=coordinates(address)
    if(p.row>sheet.document.rows||p.col>sheet.document.cols)return null
    const stored=sheet.document.cells[address]?.value??null
    const raw=stored===''?null:stored
    if(typeof raw!=='string'||!raw.startsWith('='))return raw
    if(active.has(key)||active.size>=80)return '#CYCLE!'
    if(blockedFormula(raw))return '#NO_COMPATIBLE!'
    active.add(key)
    let result:Value
    try{
      // A parser per active formula avoids reentrant parser state corruption.
      const parser=new FormulaParser({
        functions:{WEBSERVICE:()=>{throw FormulaParser.FormulaError.NAME}},
        onCell:ref=>{const v=value(ref.sheet??sheet.name,cellAddress(ref.row,ref.col));if(typeof v==='string'&&v.startsWith('#'))throw Error(v);return v},
        onRange:ref=>{
          const target=sheets.find(s=>s.name.toUpperCase()===(ref.sheet??sheet.name).toUpperCase());if(!target)throw Error('#REF!')
          const toRow=Math.min(ref.to.row,target.document.rows),toCol=Math.min(ref.to.col,target.document.cols)
          if((toRow-ref.from.row+1)*(toCol-ref.from.col+1)>15000)throw Error('#RANGE!')
          return Array.from({length:Math.max(0,toRow-ref.from.row+1)},(_,r)=>Array.from({length:Math.max(0,toCol-ref.from.col+1)},(_,c)=>{const v=value(target.name,cellAddress(ref.from.row+r,ref.from.col+c));if(typeof v==='string'&&v.startsWith('#'))throw Error(v);return v}))
        },
      })
      const parsed=parser.parse(normalizeFormula(raw.slice(1)),{sheet:sheet.name,row:p.row,col:p.col})
      result=parsed instanceof Error?String(parsed):typeof parsed==='number'&&!Number.isFinite(parsed)?'#NUM!':typeof parsed==='number'||typeof parsed==='boolean'||typeof parsed==='string'?parsed:parsed===null?null:'#VALUE!'
    }catch(error){const text=String(error);result=text.match(/#[A-Z_0-9/]+[!?]/)?.[0]??'#FORMULA!'}
    active.delete(key);cache.set(key,result);return result
  }
  return {value}
}
export function displayCell(value:Value,format?:string){
  if(value===null||value==='')return ''
  if(typeof value!=='number')return typeof value==='string'&&value.startsWith("'")?value.slice(1):String(value)
  if(format&&/[dy]/i.test(format.replace(/"[^"]*"/g,''))){const date=new Date(Date.UTC(1899,11,30)+value*86400000);return new Intl.DateTimeFormat('es-AR',{timeZone:'UTC',...(format.includes('dddd')?{weekday:'long' as const,day:'numeric' as const,month:'long' as const,year:'numeric' as const}:{day:'numeric' as const,month:'numeric' as const,year:'numeric' as const})}).format(date)}
  if(format?.includes('%'))return new Intl.NumberFormat('es-AR',{style:'percent',maximumFractionDigits:2}).format(value)
  if(format?.includes('$'))return new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:2,maximumFractionDigits:2}).format(value)
  return new Intl.NumberFormat('es-AR',{maximumFractionDigits:6}).format(value)
}
export function formulaErrors(document:SheetDocument,name='Hoja'){
  const calc=calculator([{name,document}]);return Object.keys(document.cells).filter(a=>{const v=calc.value(name,a);return typeof v==='string'&&v.startsWith('#')})
}
