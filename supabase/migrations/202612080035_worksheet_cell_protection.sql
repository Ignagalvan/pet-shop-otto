-- Local-only editing preferences. Business movements do not use the manual-cell batch.
begin;
create table public.worksheet_cell_protection (
 id boolean primary key default true check(id), revision bigint not null default 0,
 cells jsonb not null default '[]' check(jsonb_typeof(cells)='array' and jsonb_array_length(cells)<=24000),
 updated_at timestamptz not null default now(),updated_by uuid references auth.users(id)
);
insert into public.worksheet_cell_protection(id) values(true);
alter table public.worksheet_cell_protection enable row level security;
create policy "Staff read worksheet protection" on public.worksheet_cell_protection for select to authenticated using(public.is_staff());
grant select on public.worksheet_cell_protection to authenticated;
create table public.worksheet_protection_operations(id uuid primary key,actor uuid not null references auth.users(id),payload jsonb not null);
alter table public.worksheet_protection_operations enable row level security;
create function public.set_worksheet_cell_protection(p_revision bigint,p_cells jsonb,p_operation_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare current worksheet_cell_protection; prior worksheet_protection_operations; k text; payload jsonb:=jsonb_build_object('revision',p_revision,'cells',p_cells);
begin
 if not is_staff() then raise exception 'No tenés permiso';end if;
 if p_operation_id is null or jsonb_typeof(p_cells)<>'array' or jsonb_array_length(p_cells)>24000 then raise exception 'Selección inválida';end if;
 select * into current from worksheet_cell_protection where id for update;
 select * into prior from worksheet_protection_operations where id=p_operation_id;
 if found then
  if prior.actor<>auth.uid() or prior.payload<>payload then raise exception 'Operación reutilizada con otros datos';end if;
  return to_jsonb(current);
 end if;
 if current.revision<>p_revision then raise exception 'La protección cambió en otra ventana. Actualizá antes de reintentar.';end if;
 for k in select jsonb_array_elements_text(p_cells) loop
  if k!~'^[0-9a-f-]{36}:(0|1|2|3|4|5|6|7|8|9|10|11)$' then raise exception 'Celda inválida';end if;
  if not exists(select 1 from product_variants where id=split_part(k,':',1)::uuid) then raise exception 'Presentación no encontrada';end if;
 end loop;
 update worksheet_cell_protection set cells=(select coalesce(jsonb_agg(v order by v),'[]') from (select distinct value v from jsonb_array_elements_text(p_cells)) x),revision=revision+1,updated_at=now(),updated_by=auth.uid() where id returning * into current;
 insert into worksheet_protection_operations values(p_operation_id,auth.uid(),payload);
 return to_jsonb(current);
end $$;
revoke all on function public.set_worksheet_cell_protection(bigint,jsonb,uuid) from public,anon;
grant execute on function public.set_worksheet_cell_protection(bigint,jsonb,uuid) to authenticated;

alter function public.apply_admin_worksheet_batch(uuid,bigint,jsonb) rename to apply_admin_worksheet_batch_without_protection;
revoke all on function public.apply_admin_worksheet_batch_without_protection(uuid,bigint,jsonb) from public,anon,authenticated;
create function public.apply_admin_worksheet_batch(p_operation_id uuid,p_revision bigint,p_commands jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare locks jsonb; cmd jsonb; vid uuid; snapshot jsonb; item jsonb; column_key text; expected jsonb; has_variant boolean;
begin
 if not is_staff() then raise exception 'No tenés permiso';end if;
 -- A successful retry remains successful even if protection was changed later.
 if exists(select 1 from worksheet_operations where id=p_operation_id) then return apply_admin_worksheet_batch_without_protection(p_operation_id,p_revision,p_commands);end if;
 select cells into locks from worksheet_cell_protection where id for share;
 snapshot:=get_admin_worksheet();
 has_variant:=exists(select 1 from jsonb_array_elements(p_commands) c where c->>'type'='variant');
 for cmd in select value from jsonb_array_elements(p_commands) loop
  vid:=coalesce(cmd->>'variantId',cmd->>'id')::uuid;
  select v into item from jsonb_array_elements(snapshot->'variants') v where v->>'id'=vid::text;
  if cmd->>'type'='variant' then
   for column_key,expected in select * from jsonb_each(jsonb_build_object('2',cmd->'data'->'cost','4',cmd->'data'->'markup','6',cmd->'data'->'kgMarkup','7',cmd->'data'->'weightKg')) loop
    if locks ? (vid::text||':'||column_key) and expected is distinct from (case column_key when '2' then item->'cost' when '4' then item->'markup' when '6' then item->'kgMarkup' else item->'weightKg' end) then raise exception 'La celda está bloqueada para escritura manual. Desbloqueala antes de editar.';end if;
   end loop;
  else
   column_key:=case when cmd->>'type'='variant_label' then '0' when cmd->>'type'='movement' then '1' when cmd->>'type'='variant_sale' and not has_variant then case when cmd->>'mode'='bag' then '5' else '8' end end;
   if column_key is not null and locks ? (vid::text||':'||column_key) then raise exception 'La celda está bloqueada para escritura manual. Los botones de stock siguen disponibles.';end if;
  end if;
 end loop;
 return apply_admin_worksheet_batch_without_protection(p_operation_id,p_revision,p_commands);
end $$;
revoke all on function public.apply_admin_worksheet_batch(uuid,bigint,jsonb) from public,anon;
grant execute on function public.apply_admin_worksheet_batch(uuid,bigint,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
