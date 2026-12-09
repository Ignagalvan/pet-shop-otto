'use client'
import {useEffect,useRef,type ReactNode} from 'react'
import {X} from 'lucide-react'
import styles from './centered-dialog.module.css'
export function CenteredDialog({title,busy=false,onClose,children}:{title:string;busy?:boolean;onClose:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null),startedOutside=useRef(false)
 useEffect(()=>{const el=ref.current;el?.showModal();return()=>el?.close()},[])
 return <dialog ref={ref} className={styles.dialog} aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)onClose()}} onPointerDown={e=>{const b=e.currentTarget.getBoundingClientRect();startedOutside.current=e.target===e.currentTarget&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)}} onClick={e=>{if(!busy&&startedOutside.current&&e.target===e.currentTarget){const b=e.currentTarget.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)onClose()}startedOutside.current=false}}>
 <header className={styles.header}><h2>{title}</h2><button type="button" aria-label={`Cerrar ${title}`} disabled={busy} onClick={onClose}><X size={20}/></button></header><div className={styles.body}>{children}</div>
 </dialog>
}
