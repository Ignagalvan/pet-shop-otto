import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash,randomUUID} from 'node:crypto'

// No URL, arbitrary container, restore target or remote database is accepted.
const db='supabase_db_otto-review-local',storage='supabase_storage_otto-review-local'
const run=(args,input)=>execFileSync('docker',args,{input,maxBuffer:256*1024*1024,stdio:['pipe','pipe','pipe']})
const identity=JSON.parse(run(['inspect',db]).toString())[0]
assert.equal(identity.Name,`/${db}`)
for(const bindings of Object.values(identity.NetworkSettings.Ports))for(const b of bindings??[])assert.equal(b.HostIp,'127.0.0.1')
const sql=(database,text)=>run(['exec','-i',db,'psql','-X','-U',database==='postgres'?'postgres':'supabase_admin','-d',database,'-v','ON_ERROR_STOP=1','-At'],text).toString().trim()
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const mediaFingerprint=folder=>run(['exec',storage,'find',folder,'-type','f','-exec','sha256sum','{}','+']).toString().split('\n').filter(Boolean).map(line=>line.replace(folder+'/','')).sort()
const root=path.resolve('.local-planilla/backups')
const schemas=['public','auth','storage','local_setup']
const tables=JSON.parse(sql('postgres',`select json_agg(json_build_object('schema',schemaname,'name',tablename) order by schemaname,tablename) from pg_tables where schemaname in ('public','auth','storage','local_setup');`))
const q=s=>'"'+s.replaceAll('"','""')+'"'
function fingerprint(database){return tables.map(t=>({table:`${t.schema}.${t.name}`,...JSON.parse(sql(database,`select json_build_object('rows',count(*),'hash',md5(coalesce(string_agg(row_to_json(t)::text,E'\\n' order by row_to_json(t)::text),''))) from ${q(t.schema)}.${q(t.name)} t;`))}))}
let folder
if(process.argv[2]==='verify'){
 folder=path.resolve(process.argv[3]??'')
 assert.equal(path.dirname(folder),root,'Solo se verifican respaldos dentro de .local-planilla/backups')
}else{
 assert.ok(!process.argv[2],'Uso: node scripts/backup-local.mjs [verify RUTA]')
 folder=path.join(root,`${new Date().toISOString().replaceAll(':','-')}-${randomUUID().slice(0,8)}`)
 await fs.mkdir(folder,{recursive:true})
 const before=fingerprint('postgres')
 const filesBefore=mediaFingerprint('/mnt')
 const dump=run(['exec',db,'pg_dump','-U','postgres','-d','postgres','--format=custom',...schemas.map(s=>`--schema=${s}`)])
 const media=run(['exec',storage,'tar','-C','/mnt','-cf','-','.'])
 assert.deepEqual(fingerprint('postgres'),before,'Los datos cambiaron durante el respaldo: repetí sin ediciones en curso')
 assert.deepEqual(mediaFingerprint('/mnt'),filesBefore,'Las fotos cambiaron durante el respaldo')
 await fs.writeFile(path.join(folder,'database.dump'),dump)
 await fs.writeFile(path.join(folder,'storage.tar'),media)
 await fs.writeFile(path.join(folder,'manifest.json'),JSON.stringify({version:1,localOnly:true,source:db,createdAt:new Date().toISOString(),schemas,files:{'database.dump':digest(dump),'storage.tar':digest(media)},fingerprints:before,mediaFingerprint:filesBefore,warning:'Contiene datos privados y hashes de autenticación. Guardar fuera de Git. No incluye claves del entorno, configuración de servicios ni secretos externos.'},null,2))
}
const manifest=JSON.parse(await fs.readFile(path.join(folder,'manifest.json'),'utf8'))
assert.equal(manifest.localOnly,true);assert.equal(manifest.source,db)
const dump=await fs.readFile(path.join(folder,'database.dump')),media=await fs.readFile(path.join(folder,'storage.tar'))
assert.equal(digest(dump),manifest.files['database.dump']);assert.equal(digest(media),manifest.files['storage.tar'])
const target=`otto_restore_${randomUUID().replaceAll('-','')}`
assert.match(target,/^otto_restore_[a-f0-9]{32}$/)
let created=false
try{
 sql('postgres',`create database ${q(target)};`);created=true
 sql(target,'drop schema public; create schema extensions; create extension if not exists "uuid-ossp" with schema extensions; create extension if not exists pgcrypto with schema extensions;')
 run(['exec','-i',db,'pg_restore','-U','supabase_admin',`--dbname=${target}`,'--exit-on-error'],dump)
 assert.deepEqual(fingerprint(target),manifest.fingerprints,'La restauración no coincide con el respaldo')
 const sourceAuth=JSON.parse(sql(target,'select json_agg(id) from public.profiles where role=\'owner\';'))
 assert.ok(sourceAuth?.length,'Falta usuario dueño restaurado')
 const restoredCatalog=JSON.parse(sql(target,`begin; set local role authenticated; set local request.jwt.claims='{"sub":"${sourceAuth[0]}","role":"authenticated"}'; select public.get_admin_worksheet(); rollback;`).split('\n').find(line=>line.startsWith('{')))
 assert.ok(Array.isArray(restoredCatalog.products));assert.ok(Array.isArray(restoredCatalog.variants))
 let denied=false
 try{sql(target,`begin; set local role authenticated; set local request.jwt.claims='{"sub":"${randomUUID()}","role":"authenticated"}'; select public.get_admin_worksheet(); rollback;`)}catch(error){denied=/Staff permission required|permission denied/i.test(error.stderr?.toString()??'')}
 assert.ok(denied,'La restauración debe seguir rechazando usuarios sin permisos de administración')
 // Extract the files only into a new disposable folder, never into the live bucket.
 const temp=`/tmp/${target}`
 run(['exec',storage,'mkdir',temp])
 try{run(['exec','-i',storage,'tar','-C',temp,'-xf','-'],media);assert.deepEqual(mediaFingerprint(temp),manifest.mediaFingerprint,'Los archivos restaurados difieren')}finally{run(['exec',storage,'rm','-r',temp])}
 const result={result:'PASS',localOnly:true,backup:folder,tablesVerified:manifest.fingerprints.length,rowsVerified:manifest.fingerprints.reduce((n,t)=>n+t.rows,0),filesVerified:manifest.mediaFingerprint.length,databaseRestored:true,mediaRestored:true,authenticatedCatalogRestored:true,sourceNotReplaced:true}
 await fs.writeFile(path.join(folder,'verification.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result))
}catch(error){console.error(error.stderr?.toString()??error.message);process.exitCode=1}finally{if(created)sql('postgres',`drop database ${q(target)} with (force);`)}
