import { z } from 'zod'

export const MAX_ROWS = 1000, MAX_COLS = 40
export const cellStyleSchema = z.object({ fill:z.string().regex(/^#[0-9a-f]{6}$/i).optional(),color:z.string().regex(/^#[0-9a-f]{6}$/i).optional(),bold:z.boolean().optional(),italic:z.boolean().optional(),size:z.number().min(8).max(48).optional(),align:z.enum(['left','center','right']).optional(),format:z.string().max(200).optional(),wrap:z.boolean().optional() })
export const sheetCellSchema = z.object({ value:z.union([z.string().max(4000),z.number().finite(),z.boolean(),z.null()]),style:cellStyleSchema.optional(),locked:z.boolean().optional() })
export type SheetCell = z.infer<typeof sheetCellSchema>
export const documentSchema = z.object({ version:z.literal(1),rows:z.number().int().min(30).max(MAX_ROWS),cols:z.number().int().min(9).max(MAX_COLS),cells:z.record(z.string().regex(/^[A-Z]{1,2}[1-9][0-9]{0,3}$/),sheetCellSchema),widths:z.array(z.number().min(40).max(600)).max(MAX_COLS),merges:z.array(z.string().regex(/^[A-Z]{1,2}[1-9][0-9]{0,3}:[A-Z]{1,2}[1-9][0-9]{0,3}$/)).max(100) }).superRefine((doc,ctx)=>{
  if(Object.keys(doc.cells).length>15000)ctx.addIssue({code:'custom',message:'La hoja supera las 15.000 celdas guardadas'})
  for(const address of Object.keys(doc.cells)) { const p=coordinates(address); if(p.row>doc.rows||p.col>doc.cols)ctx.addIssue({code:'custom',message:`Celda fuera de la hoja: ${address}`}) }
  const covered=new Set<string>()
  for(const merge of doc.merges){const [a,b]=merge.split(':').map(coordinates);if(a.row>b.row||a.col>b.col||b.row>doc.rows||b.col>doc.cols||(b.row-a.row+1)*(b.col-a.col+1)>400){ctx.addIssue({code:'custom',message:'Combinación fuera de rango'});continue}for(let r=a.row;r<=b.row;r++)for(let c=a.col;c<=b.col;c++){const k=cellAddress(r,c);if(covered.has(k))ctx.addIssue({code:'custom',message:'Combinaciones superpuestas'});covered.add(k)}}
})
export type SheetDocument = z.infer<typeof documentSchema>
export type MonthlySheet = {id:string;name:string;revision:number;document:SheetDocument;updated_at?:string}
export function columnName(col:number){let name='';for(let n=col;n>0;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name;return name}
export function cellAddress(row:number,col:number){return `${columnName(col)}${row}`}
export function coordinates(address:string){const match=/^\$?([A-Z]{1,2})\$?([1-9][0-9]*)$/i.exec(address);if(!match)throw Error('Referencia inválida');return {row:Number(match[2]),col:[...match[1].toUpperCase()].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)}}
export function blankDocument():SheetDocument{return {version:1,rows:150,cols:12,cells:{},widths:Array(12).fill(110),merges:[]}}
export const monthNames=['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE']
export function monthTemplate(year:number,month:number):SheetDocument{
  if(!Number.isInteger(year)||year<2000||year>2100||!Number.isInteger(month)||month<1||month>12)throw Error('Mes o año inválido')
  const d=blankDocument();d.widths=[125,105,105,120,200,185,140,225,290,100,100,100];d.merges=['A1:E2','B3:C3','B4:C4','B5:C5','B6:C6']
  const set=(a:string,value:SheetCell['value'],style?:SheetCell['style'])=>{d.cells[a]={value,...(style?{style}:{})}}
  const blue={fill:'#dae9f8'},green={color:'#4ea72e'},orange={color:'#e87331'},purple={color:'#bb6eb4'},money={format:'$#,##0.00'}
  set('A1',`VENTAS ${monthNames[month-1]} ${String(year).slice(-2)}`,{...blue,size:26,align:'center'})
  for(const a of ['A3','B3','D3'])set(a,'TOTAL',{...blue,align:'center'})
  set('E3','TOTAL VENTAS',{...blue,align:'center'})
  set('A4','=SUM(A7:A150)',{...money,...orange});set('B4','=SUM(B7:C150)',{...money,...green});set('D4','=SUM(D7:D150)',{...money,...purple});set('E4','=SUM(A4:D4)',{...money,...orange})
  set('A5','=A4*25/100',{...money,...orange});set('B5','=B4*37/100',{...money,...green});set('D5','=D4*50/100',{...money,...purple});set('E5','=SUM(A5:D5)',{...money,...green})
  ;[['A6','VENTA BOLSA $',orange],['B6','VENTA X KILO $',green],['D6','VENTAS $',purple],['E6','% BRUTO Y NETO',green]].forEach(([a,v,s])=>set(a as string,v as string,s as SheetCell['style']))
  set('F1','=E5-G6',{...money,fill:'#b6e5a2'});set('F2','RENTA OTTO',{align:'center'});set('H1','=E4-E5',{...money,fill:'#fbe2d5'});set('H2','REPOSICION MERCADERIA')
  set('F6','GASTOS',{align:'center'});set('G6','=SUM(G7:G16)',{...money,bold:true});set('H4','TOTAL COMPRAS');set('H5','=SUM(H7:H150)',{...money,fill:'#fbe2d5'});set('H6','COMPRAS MERCADERIA')
  const expenses=['ALQUILER (a dueño)','TELEFONO','LUZ','Nafta Reparto','Bolsas Plasticas','Monotributo','Art. Limpieza','Comercio e Industria','Publicidad']
  expenses.forEach((v,i)=>set(`F${i+7}`,v))
  for(let r=7;r<=150;r++){for(const c of ['A','B','C','D','G','H'])set(`${c}${r}`,'',{...money,...(c==='A'?orange:c==='B'||c==='C'?green:c==='D'?purple:c==='G'?{color:'#ff0000'}:{})})}
  set('E10','PROMEDIO DIARIO',{...blue,align:'center'});set('E11','=IF(E15=0,"",E4/E15)',{...money,fill:'#00b050',color:'#ffff00'});set('E14','DIAS DE VENTAS',{...blue,align:'center'});set('E15','',{fill:'#00b050',color:'#ffff00'})
  set('F16','Ingreso de Clientes X Dia',{fill:'#f2ceef'});['LUNES','MARTES','MIERCOLES','JUEVES','VIERNES','SABADO','DOMINGO'].forEach((v,i)=>set(`E${17+i}`,v,{fill:'#f2ceef',align:'center'}));set('G24','=SUM(G17:G23)',green)
  for(const [a,v]of [['E26','DIA DE VENTA'],['F26','VENTA'],['G26','FACTURACION']])set(a,v,{fill:'#fbe2d5',bold:true,align:'center'})
  for(let day=1;day<=31;day++){const row=26+day;set(`E${row}`,day===1?`=DATE(${year},${month},1)`:`=IF(E${row-1}="","",IF(E${row-1}+1>DATE(${year},${month+1},0),"",E${row-1}+1))`,{format:'dddd, d "de" mmmm "de" yyyy',bold:true,size:10});set(`F${row}`,'',money);set(`G${row}`,'',money)}
  return d
}
export function parseCellInput(raw:string):SheetCell['value']{
  if(raw.startsWith("'"))return raw
  if(raw.startsWith('='))return raw
  const text=raw.trim()
  if(text==='')return ''
  if(/^[-+]?\d+(?:[.,]\d+)?$/.test(text)){const value=Number(text.replace(',','.'));if(Number.isFinite(value))return value}
  if(/^[-+]?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(text))return Number(text.replaceAll('.','').replace(',','.'))
  return raw
}
export function pasteCells(doc:SheetDocument,start:string,text:string):SheetDocument{
  const origin=coordinates(start),lines=text.replace(/\r/g,'').replace(/\n$/,'').split('\n').map(row=>row.split('\t'))
  if(lines.reduce((n,r)=>n+r.length,0)>5000)throw Error('Pegá hasta 5.000 celdas a la vez')
  const next=structuredClone(doc)
  lines.forEach((row,ri)=>row.forEach((value,ci)=>{const r=origin.row+ri,c=origin.col+ci;if(r>doc.rows||c>doc.cols)throw Error('El pegado supera el tamaño de la hoja. Agregá filas o columnas.');const a=cellAddress(r,c);if(doc.cells[a]?.locked)throw Error(`La celda ${a} está bloqueada. Desbloqueala antes de pegar.`);next.cells[a]={...next.cells[a],value:parseCellInput(value)}}))
  return documentSchema.parse(next)
}
