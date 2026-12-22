import type {ReactNode} from 'react'
import {ChevronDown} from 'lucide-react'
import styles from './worksheet-toolbar.module.css'

export function WorksheetMenu({label,children}:{label:string;children:ReactNode}){
 return <details data-dismiss-menu className={styles.menu}>
  <summary className={styles.control}>{label}<ChevronDown size={14} aria-hidden="true"/></summary>
  <div className={styles.panel}>{children}</div>
 </details>
}
