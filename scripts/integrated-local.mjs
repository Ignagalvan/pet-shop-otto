import { execFileSync, spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../', import.meta.url))
if (process.env.NETLIFY || process.env.VERCEL) throw new Error('Este lanzador no se usa en hosting')
const status = JSON.parse(execFileSync(process.execPath, [path.join(root, 'node_modules/supabase/dist/supabase.js'), 'status', '-o', 'json'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
if (!status.API_URL || !['localhost', '127.0.0.1'].includes(new URL(status.API_URL).hostname) || new URL(status.API_URL).port !== '54321') throw new Error('Se requiere Supabase local en puerto 54321')
const env = { ...process.env, OTTO_LOCAL_PLANILLA: '0', OTTO_INTEGRATED_REVIEW: '1', NEXT_PUBLIC_OTTO_INTEGRATED_REVIEW: '1', NEXT_PUBLIC_SUPABASE_URL: status.API_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY, SUPABASE_SECRET_KEY: status.SERVICE_ROLE_KEY, NEXT_TELEMETRY_DISABLED: '1' }
console.log('App existente con Supabase local: http://127.0.0.1:3130/admin/planilla')
const child = spawn(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'dev', '--webpack', '--hostname', '127.0.0.1', '--port', '3130'], { cwd: root, env, stdio: 'inherit', windowsHide: true })
child.on('exit', code => { process.exitCode = code ?? 1 })
