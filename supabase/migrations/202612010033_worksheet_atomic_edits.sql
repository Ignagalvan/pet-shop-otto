begin;
create function public.apply_admin_worksheet_batch(p_operation_id uuid,p_revision bigint,p_commands jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare saved worksheet_operations; command jsonb; current_revision bigint; counter integer:=0;
begin
 if not is_staff() then raise exception 'Staff permission required'; end if;
 if p_operation_id is null or p_commands is null or jsonb_typeof(p_commands)<>'array' or jsonb_array_length(p_commands) not between 1 and 4 then raise exception 'Edición inválida'; end if;
 select revision into current_revision from worksheet_clock where id for update;
 select * into saved from worksheet_operations where id=p_operation_id;
 if found then
  if saved.actor_id<>auth.uid() or saved.payload<>jsonb_build_object('type','cell_batch','commands',p_commands,'revision',p_revision) then raise exception 'Operación reutilizada con otros cambios'; end if;
  return get_admin_worksheet();
 end if;
 if current_revision<>p_revision then raise exception 'Los datos cambiaron en otra ventana. Reintentá para revisar.'; end if;
 for command in select value from jsonb_array_elements(p_commands) loop
  if command->>'type' not in ('variant','variant_label','variant_sale','movement') or command->>'type'='movement' and command->>'kind'<>'adjust_bag' then raise exception 'Comando no admitido para edición automática'; end if;
  counter:=counter+1;
  perform apply_admin_worksheet(md5(p_operation_id::text||'-cell-'||counter)::uuid,current_revision,command);
  select revision into current_revision from worksheet_clock where id;
 end loop;
 insert into worksheet_operations(id,actor_id,payload) values(p_operation_id,auth.uid(),jsonb_build_object('type','cell_batch','commands',p_commands,'revision',p_revision));
 return get_admin_worksheet();
end $$;
revoke all on function public.apply_admin_worksheet_batch(uuid,bigint,jsonb) from public,anon;
grant execute on function public.apply_admin_worksheet_batch(uuid,bigint,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
