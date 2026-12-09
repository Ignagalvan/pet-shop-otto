import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

if (process.env.NETLIFY || process.env.VERCEL) throw new Error('La revisión de planilla no se ejecuta en hosting')
const root = fileURLToPath(new URL('../', import.meta.url))
const env = { ...process.env, OTTO_LOCAL_PLANILLA: '1', NEXT_TELEMETRY_DISABLED: '1' }
// Prevent inherited credentials from being used accidentally. Empty values also
// prevent Next's dotenv loader from replacing them with production credentials.
for (const key of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY']) env[key] = ''
const port = process.argv[2] || '3120'
if (!/^\d{4,5}$/.test(port)) throw new Error('Puerto inválido')
console.log(`Revisión aislada: http://127.0.0.1:${port}/revision-local`)
const child = spawn(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'dev', '--hostname', '127.0.0.1', '--port', port], { cwd: root, env, stdio: 'inherit', windowsHide: true })
child.on('exit', code => { process.exitCode = code ?? 1 })
child.on('error', error => { console.error(error.message); process.exitCode = 1 })
