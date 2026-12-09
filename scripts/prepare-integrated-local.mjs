import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash, randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const root = process.cwd(), container = 'supabase_db_otto-review-local'
const docker = ['C:/Program Files/Docker/Docker/resources/bin/docker.exe', 'C:/Users/ignad/AppData/Local/Programs/DockerDesktop/resources/bin/docker.exe'].find(p => { try { execFileSync(p, ['version', '--format', '{{.Client.Version}}'], { stdio: 'ignore' }); return true } catch { return false } })
if (!docker) throw new Error('Docker no está disponible')
const identity = JSON.parse(execFileSync(docker, ['inspect', container], { encoding: 'utf8' }))[0]
if (identity.Name !== `/${container}`) throw new Error('Contenedor local incorrecto')
function sql(text) { return execFileSync(docker, ['exec', '-i', container, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At'], { input: text, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }) }
sql('create schema if not exists local_setup; create table if not exists local_setup.applied(file text primary key, hash text not null);')
const applied = new Map(sql('select file||\'|\'||hash from local_setup.applied').trim().split('\n').filter(Boolean).map(s => s.split('|')))
const files = (await fs.readdir('supabase/migrations')).filter(f => f.endsWith('.sql') && !/verify|clear_test|disable_unverified|batch_product|publish_ready|product_descriptions|complete_ready/.test(f)).sort()
for (const file of files) {
  const source = (await fs.readFile(path.join('supabase/migrations', file), 'utf8')).replaceAll('\r\n', '\n')
  const hash = createHash('sha256').update(source).digest('hex')
  if (applied.has(file)) { if (applied.get(file) !== hash) throw new Error(`Cambió una migración ya aplicada: ${file}`); continue }
  sql(source)
  sql(`insert into local_setup.applied values('${file}','${hash}')`)
  console.log(`Migración local: ${file}`)
}
sql(await fs.readFile('supabase/seed.sql', 'utf8'))
sql("grant usage on schema public to anon,authenticated,service_role; grant select on all tables in schema public to anon,authenticated; grant all on all tables in schema public to service_role; grant usage,select on all sequences in schema public to authenticated,service_role; notify pgrst,'reload schema';")
const cli = path.join(root, 'node_modules/supabase/dist/supabase.js')
const status = JSON.parse(execFileSync(process.execPath, [cli, 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
const url = status.API_URL
if (!url || !['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw new Error('URL no local')
const localDir = path.join(root, '.local-planilla')
await fs.mkdir(localDir, { recursive: true })
const credentialsPath = path.join(localDir, 'integrated-credentials.json')
let credentials
try { credentials = JSON.parse(await fs.readFile(credentialsPath, 'utf8')) } catch { credentials = { email: 'dueno@otto.local', password: `Local-${randomBytes(12).toString('hex')}` } }
const client = createClient(url, status.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const users = await client.auth.admin.listUsers()
if (users.error) throw users.error
let user = users.data.users.find(u => u.email === credentials.email)
if (!user) { const result = await client.auth.admin.createUser({ email: credentials.email, password: credentials.password, email_confirm: true }); if (result.error) throw result.error; user = result.data.user }
const profile = await client.from('profiles').upsert({ id: user.id, role: 'owner', full_name: 'Dueño · pruebas locales' })
if (profile.error) throw profile.error
await fs.writeFile(credentialsPath, JSON.stringify(credentials, null, 2))
console.log('Base local preparada. Credenciales de prueba guardadas en .local-planilla/integrated-credentials.json. No se usaron cuentas de producción.')
