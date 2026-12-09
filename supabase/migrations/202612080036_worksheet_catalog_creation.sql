-- Atomic catalog creation: never leave half a product after a failed presentation.
begin;
alter function public.apply_admin_worksheet(uuid,bigint,jsonb) rename to apply_admin_worksheet_before_catalog;
revoke all on function public.apply_admin_worksheet_before_catalog(uuid,bigint,jsonb) from public,anon,authenticated;
create function public.apply_admin_worksheet(p_operation_id uuid,p_revision bigint,p_command jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare kind text:=p_command->>'type'; prior worksheet_operations; current_revision bigint; pid uuid; vid uuid:=gen_random_uuid(); q numeric; result jsonb;
begin
 if not is_staff() then raise exception 'No tenés permiso';end if;
 if kind not in ('create_product','create_presentation') then return apply_admin_worksheet_before_catalog(p_operation_id,p_revision,p_command);end if;
 if p_operation_id is null then raise exception 'Operación inválida';end if;
 perform pg_advisory_xact_lock(hashtext('catalog-op:'||p_operation_id::text));
 select * into prior from worksheet_operations where id=p_operation_id;
 if found then
  if prior.actor_id<>auth.uid() or prior.payload<>p_command then raise exception 'Operación reutilizada con otros datos';end if;
  return get_admin_worksheet();
 end if;
 select revision into current_revision from worksheet_clock where id for update;
 if current_revision<>p_revision then raise exception 'Los datos cambiaron. Actualizá antes de guardar.';end if;
 q:=(p_command->>'stock')::numeric;
 if q is null or q<0 or q>1000000 or q<>trunc(q) then raise exception 'El stock inicial debe ser entero y no negativo';end if;
 if kind='create_product' then
  pid:=gen_random_uuid();
  perform apply_admin_worksheet_before_catalog(gen_random_uuid(),current_revision,jsonb_build_object('type','product','id',pid,'data',p_command->'product'));
 else
  pid:=(p_command->>'productId')::uuid;
  if not exists(select 1 from products where id=pid and active) then raise exception 'Producto no encontrado o archivado';end if;
 end if;
 select revision into current_revision from worksheet_clock where id;
 perform apply_admin_worksheet_before_catalog(gen_random_uuid(),current_revision,jsonb_build_object('type','variant','id',vid,'productId',pid,'data',p_command->'variant'));
 if q>0 then
  select revision into current_revision from worksheet_clock where id;
  perform apply_admin_worksheet_before_catalog(gen_random_uuid(),current_revision,jsonb_build_object('type','movement','variantId',vid,'kind','incoming','quantity',q,'reason','Stock inicial al crear producto o presentación'));
 end if;
 insert into worksheet_operations(id,actor_id,payload) values(p_operation_id,auth.uid(),p_command);
 result:=get_admin_worksheet();
 return result;
end $$;
revoke all on function public.apply_admin_worksheet(uuid,bigint,jsonb) from public,anon;
grant execute on function public.apply_admin_worksheet(uuid,bigint,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
