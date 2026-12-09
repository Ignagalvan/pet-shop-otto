import {cellAddress,coordinates,documentSchema,type SheetDocument} from './monthly'

/** Editing protection, not an authorization boundary. Buttons use the business APIs. */
export function selectedAddresses(range:string,rows:number,cols:number){
 const parts=range.trim().toUpperCase().split(':')
 if(parts.length>2||parts.some(p=>!p))throw Error('Usá una celda o un rango, por ejemplo B2 o B2:D8.')
 const a=coordinates(parts[0]),b=coordinates(parts[1]??parts[0])
 const first={row:Math.min(a.row,b.row),col:Math.min(a.col,b.col)},last={row:Math.max(a.row,b.row),col:Math.max(a.col,b.col)}
 if(last.row>rows||last.col>cols)throw Error('La selección está fuera de la hoja.')
 if((last.row-first.row+1)*(last.col-first.col+1)>5000)throw Error('Seleccioná hasta 5.000 celdas por vez.')
 const result:string[]=[]
 for(let r=first.row;r<=last.row;r++)for(let c=first.col;c<=last.col;c++)result.push(cellAddress(r,c))
 return result
}
export function protectCells(doc:SheetDocument,range:string,locked:boolean){
 const addresses=new Set(selectedAddresses(range,doc.rows,doc.cols))
 // A merged cell has one editable anchor; selecting any part protects the anchor too.
 for(const merge of doc.merges){const members=selectedAddresses(merge,doc.rows,doc.cols);if(members.some(a=>addresses.has(a)))members.forEach(a=>addresses.add(a))}
 const next=structuredClone(doc)
 for(const address of addresses){const old=next.cells[address]??{value:''};next.cells[address]={...old,locked}}
 return documentSchema.parse(next)
}
export function editCellValue(doc:SheetDocument,address:string,value:string|number|boolean|null){
 selectedAddresses(address,doc.rows,doc.cols)
 if(doc.cells[address]?.locked)throw Error(`La celda ${address} está bloqueada. Podés desbloquearla desde Protección.`)
 return documentSchema.parse({...doc,cells:{...doc.cells,[address]:{...doc.cells[address],value}}})
}
export function assertProtectedValues(before:SheetDocument,after:SheetDocument){
 for(const [address,cell]of Object.entries(before.cells)){
  // The owner can explicitly unlock the cell. Remaining locked cells keep their inputs;
  // calculated results can change when their dependencies change.
  if(cell.locked&&after.cells[address]?.locked&&JSON.stringify(cell.value)!==JSON.stringify(after.cells[address].value))throw Error(`La celda ${address} está bloqueada. Desbloqueala antes de editar.`)
 }
}
export const stockCellKey=(variant:string,column:number)=>`${variant}:${column}`
