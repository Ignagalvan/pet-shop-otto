// Removes only the exact temporary sheet authored by the browser verification.
import {execFileSync} from 'node:child_process'
const docker='C:/Program Files/Docker/Docker/resources/bin/docker.exe',container='supabase_db_otto-review-local'
const identity=JSON.parse(execFileSync(docker,['inspect',container],{encoding:'utf8'}))[0]
if(identity.Name!=='/'+container)throw Error('Contenedor local incorrecto')
const sql=`begin;do $$ declare s admin_sheets;begin
 select * into s from admin_sheets where name='PRUEBA PROTECCION UI' for update;
 if not found then return;end if;
 if (select count(*) from jsonb_object_keys(s.document->'cells'))<>2 or s.document#>>'{cells,A1,value}'<>'=B1*2' or s.document#>>'{cells,B1,value}'<>'4' then raise exception 'La hoja ya no coincide con la prueba; se conserva sin borrar';end if;
 delete from admin_sheet_history where sheet_id=s.id;
 delete from admin_sheet_operations where sheet_id=s.id;
 delete from admin_sheets where id=s.id;
 end $$;commit;`
execFileSync(docker,['exec','-i',container,'psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-At'],{input:sql,stdio:['pipe','pipe','pipe']})
console.log('Retirada únicamente la hoja temporal PRUEBA PROTECCION UI. Se conservaron las hojas existentes.')
