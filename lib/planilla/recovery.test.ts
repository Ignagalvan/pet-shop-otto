import {it,expect,vi,afterEach} from 'vitest'
import {saveDraft,recoveryDrafts,removeDraft} from './recovery'
import {blankDocument} from './monthly'
afterEach(()=>vi.unstubAllGlobals())
it('conserva los pendientes al recargar y separa las cuentas del navegador',()=>{
 const values=new Map<string,string>();vi.stubGlobal('localStorage',{setItem:(k:string,v:string)=>values.set(k,v),getItem:(k:string)=>values.get(k),removeItem:(k:string)=>values.delete(k),key:(i:number)=>[...values.keys()][i],get length(){return values.size}})
 const draft={version:1 as const,id:'draft1',at:new Date().toISOString(),kind:'sheet' as const,sheet:{id:'sheet1',name:'MES',revision:1,document:blankDocument()}}
 expect(saveDraft('owner1',draft)).toBe('');expect(recoveryDrafts('owner1')).toEqual([draft]);expect(recoveryDrafts('owner2')).toEqual([])
 removeDraft('owner1','draft1');expect(recoveryDrafts('owner1')).toEqual([])
})
it('avisa si el navegador rechaza la copia, en vez de anunciar un respaldo inexistente',()=>{
 vi.stubGlobal('localStorage',{setItem:()=>{throw Error('Quota')}})
 expect(saveDraft('owner',{version:1,id:'x',at:'',kind:'stock',queue:[]})).toContain('No se pudo guardar')
})
