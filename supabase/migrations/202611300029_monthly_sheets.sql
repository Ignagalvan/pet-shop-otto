-- Local review only. Monthly cells cannot modify products, stock, orders or payments.
create table public.admin_sheets (
 id uuid primary key,
 name text not null check(length(trim(name)) between 1 and 31 and upper(trim(name)) <> 'STOCK Y PRECIO'),
 document jsonb not null check(jsonb_typeof(document)='object' and pg_column_size(document)<3000000),
 revision bigint not null default 1,
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id)
);
create unique index admin_sheets_name_unique on public.admin_sheets(lower(trim(name)));
alter table public.admin_sheets enable row level security;
create policy "Staff read monthly sheets" on public.admin_sheets for select to authenticated using(public.is_staff());
grant select on public.admin_sheets to authenticated;
create table public.admin_sheet_history(id bigint generated always as identity primary key,sheet_id uuid not null references public.admin_sheets(id),revision bigint not null,name text not null,document jsonb not null,saved_at timestamptz not null default now(),saved_by uuid references auth.users(id));
alter table public.admin_sheet_history enable row level security;
create policy "Staff read monthly history" on public.admin_sheet_history for select to authenticated using(public.is_staff());
grant select on public.admin_sheet_history to authenticated;
create table public.admin_sheet_operations(id uuid primary key,sheet_id uuid not null,payload_hash text not null);
alter table public.admin_sheet_operations enable row level security;
create function public.save_admin_sheet(p_id uuid,p_name text,p_document jsonb,p_revision bigint,p_operation_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare item admin_sheets; previous admin_sheet_operations; signature text;
begin
 if not public.is_staff() then raise exception 'No tenés permiso para editar hojas';end if;
 signature:=md5(jsonb_build_object('id',p_id,'name',p_name,'document',p_document,'revision',p_revision)::text);
 perform pg_advisory_xact_lock(hashtext('sheet-op:'||p_operation_id::text));
 select * into previous from admin_sheet_operations where id=p_operation_id;
 if found then
  if previous.payload_hash<>signature then raise exception 'La operación ya se usó con otros datos';end if;
  return (select to_jsonb(s) from admin_sheets s where id=previous.sheet_id);
 end if;
 perform pg_advisory_xact_lock(hashtext('sheet:'||p_id::text));
 select * into item from admin_sheets where id=p_id for update;
 if found then
  if item.revision<>p_revision then raise exception 'Esta hoja cambió en otra ventana. Recargá antes de guardar';end if;
  insert into admin_sheet_history(sheet_id,revision,name,document,saved_by) values(item.id,item.revision,item.name,item.document,auth.uid());
  update admin_sheets set name=trim(p_name),document=p_document,revision=revision+1,updated_at=now(),updated_by=auth.uid() where id=p_id returning * into item;
 else
  if p_revision<>0 then raise exception 'Hoja no encontrada';end if;
  insert into admin_sheets(id,name,document,updated_by) values(p_id,trim(p_name),p_document,auth.uid()) returning * into item;
 end if;
 insert into admin_sheet_operations values(p_operation_id,item.id,signature);
 return to_jsonb(item);
end $$;
revoke all on function public.save_admin_sheet(uuid,text,jsonb,bigint,uuid) from public,anon;
grant execute on function public.save_admin_sheet(uuid,text,jsonb,bigint,uuid) to authenticated;
