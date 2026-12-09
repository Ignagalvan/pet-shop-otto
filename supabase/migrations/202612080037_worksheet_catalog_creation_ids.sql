-- The existing RPC uses its operation UUID for new records; an explicit id means edit.
begin;
do $patch$
declare src text;
begin
 select pg_get_functiondef('public.apply_admin_worksheet(uuid,bigint,jsonb)'::regprocedure) into src;
 if position('jsonb_build_object(''type'',''product'',''id'',pid' in src)=0 then raise exception 'No se encontró el alta atómica de catálogo';end if;
 src:=replace(src,'apply_admin_worksheet_before_catalog(gen_random_uuid(),current_revision,jsonb_build_object(''type'',''product'',''id'',pid,''data'',p_command->''product''))','apply_admin_worksheet_before_catalog(pid,current_revision,jsonb_build_object(''type'',''product'',''data'',p_command->''product''))');
 src:=replace(src,'apply_admin_worksheet_before_catalog(gen_random_uuid(),current_revision,jsonb_build_object(''type'',''variant'',''id'',vid,''productId'',pid,''data'',p_command->''variant''))','apply_admin_worksheet_before_catalog(vid,current_revision,jsonb_build_object(''type'',''variant'',''productId'',pid,''data'',p_command->''variant''))');
 execute src;
end $patch$;
notify pgrst,'reload schema';
commit;
