'use client'
import {useEffect,type RefObject} from 'react'

/** One listener per workbook, including the stock sheet's nested menus. */
export function useDismissMenus(root:RefObject<HTMLElement|null>){
 useEffect(()=>{
  const element=root.current
  if(!element)return
  const menus=()=>Array.from(element.querySelectorAll<HTMLDetailsElement>('details[data-dismiss-menu]'))
  const click=(event:MouseEvent)=>{
   if(!(event.target instanceof Element))return
   const target=event.target
   for(const menu of menus())if(menu.open&&(!menu.contains(target)||!!target.closest('button:not(:disabled),a[href]')))menu.open=false
  }
  const key=(event:KeyboardEvent)=>{
   if(event.key!=='Escape')return
   const open=menus().filter(menu=>menu.open)
   if(!open.length)return
   event.preventDefault()
   for(const menu of open){menu.open=false;menu.querySelector('summary')?.focus()}
  }
  const toggle=(event:Event)=>{
   const opened=event.target
   if(!(opened instanceof HTMLDetailsElement)||!opened.open||!opened.hasAttribute('data-dismiss-menu'))return
   for(const menu of menus())if(menu!==opened)menu.open=false
  }
  document.addEventListener('click',click)
  document.addEventListener('keydown',key)
  element.addEventListener('toggle',toggle,true)
  return()=>{document.removeEventListener('click',click);document.removeEventListener('keydown',key);element.removeEventListener('toggle',toggle,true)}
 },[root])
}
