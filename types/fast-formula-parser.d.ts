declare module 'fast-formula-parser' {
  type CellRef = {sheet?:string;row:number;col:number}
  type RangeRef = {sheet?:string;from:CellRef;to:CellRef}
  export default class FormulaParser {
    static FormulaError: { REF: Error; VALUE: Error; NAME: Error }
    constructor(options:{onCell:(ref:CellRef)=>unknown;onRange:(ref:RangeRef)=>unknown[][];functions?:Record<string,(...args:unknown[])=>unknown>})
    parse(formula:string,position:CellRef):unknown
  }
}
