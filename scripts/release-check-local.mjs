import {execFileSync,spawn} from 'node:child_process'
import path from 'node:path'
const mode=process.argv[2]
if(!['build','start'].includes(mode)||process.env.NETLIFY||process.env.VERCEL)throw Error('Usar build/start exclusivamente desde esta computadora')
const root=process.cwd(),status=JSON.parse(execFileSync(process.execPath,['node_modules/supabase/dist/supabase.js','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}))
if(status.API_URL!=='http://127.0.0.1:54321')throw Error('Se requiere la base aislada local')
const env={...process.env,OTTO_RELEASE_CHECK:'1',OTTO_WORKSHEET_ENABLED:'1',OTTO_WORKSHEET_ORIGIN:'http://127.0.0.1:3160',OTTO_INTEGRATED_REVIEW:'0',OTTO_LOCAL_PLANILLA:'0',NEXT_PUBLIC_OTTO_INTEGRATED_REVIEW:'0',NEXT_PUBLIC_SUPABASE_URL:status.API_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY:status.ANON_KEY,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:status.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:status.SERVICE_ROLE_KEY,SUPABASE_SECRET_KEY:status.SERVICE_ROLE_KEY,NEXT_TELEMETRY_DISABLED:'1'}
console.log(mode==='build'?'Compilación de producción con base local aislada; no publica.':'Ensayo de producción SOLO LOCAL: http://127.0.0.1:3160/admin/productos')
const child=spawn(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),mode,...(mode==='build'?['--webpack']:['--hostname','127.0.0.1','--port','3160'])],{env,stdio:'inherit',windowsHide:true})
child.on('exit',code=>{process.exitCode=code??1})
