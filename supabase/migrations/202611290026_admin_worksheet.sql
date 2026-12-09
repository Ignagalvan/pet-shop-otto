-- Schema only. All edits use the existing catalog, inventory and audit tables.
begin;
create table public.worksheet_clock(id boolean primary key default true check(id), revision bigint not null default 0);
insert into public.worksheet_clock values(true,0);
alter table public.worksheet_clock enable row level security;
create policy "Staff worksheet clock" on public.worksheet_clock for select to authenticated using(public.is_staff());
create table public.worksheet_operations(id uuid primary key, actor_id uuid not null references public.profiles(id), payload jsonb not null, created_at timestamptz not null default now());
alter table public.worksheet_operations enable row level security;
create function public.tick_worksheet() returns trigger language plpgsql security definer set search_path=public as $$ begin update worksheet_clock set revision=revision+1 where id; return null; end $$;
do $$ declare t text; begin foreach t in array array['products','product_variants','variant_costs','inventory','loose_inventory'] loop execute format('create trigger worksheet_tick after insert or update or delete on public.%I for each statement execute function public.tick_worksheet()',t); end loop; end $$;

create function public.get_admin_worksheet() returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb;
begin
 if not public.is_staff() then raise exception 'Staff permission required'; end if;
 select jsonb_build_object('version',1,'revision',(select revision from worksheet_clock where id),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'brand',coalesce(b.name,''),'category',coalesce(c.name,''),'description',coalesce(p.description,''),'image',coalesce(p.image_path,''),'published',p.published,'archived',not p.active,'looseKg',l.quantity_kg,'actualLoosePrice',l.price_per_kg,'looseBasis',(select v.id from product_variants v where v.product_id=p.id and v.sells_by_kg and v.active order by v.created_at limit 1)) order by p.name) from products p left join brands b on b.id=p.brand_id left join categories c on c.id=p.category_id left join loose_inventory l on l.stock_group_key=p.stock_group_key),'[]'),
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'productId',v.product_id,'sku',coalesce(v.sku,v.id::text),'label',coalesce(nullif(v.presentation,''),p.name),'stock',coalesce(i.quantity,0),'cost',coalesce(vc.purchase_cost,0),'markup',coalesce(vc.package_margin_percent,0),'kgMarkup',coalesce(vc.kg_margin_percent,0),'rounding',coalesce(vc.rounding_step,100),'weightKg',v.package_weight_kg,'actualPackagePrice',v.package_price,'incoming',coalesce((select sum(greatest(sm.quantity_change,0)) from stock_movements sm where sm.variant_id=v.id),0),'sold',coalesce((select -sum(sm.quantity_change) from stock_movements sm where sm.variant_id=v.id and sm.reference_type='order'),0),'opened',coalesce((select -sum(sm.quantity_change) from stock_movements sm where sm.variant_id=v.id and sm.reference_type='bag_opening'),0)) order by p.name,v.presentation) from product_variants v join products p on p.id=v.product_id left join inventory i on i.variant_id=v.id left join variant_costs vc on vc.variant_id=v.id where v.active),'[]'),
 'orders','[]'::jsonb,'events','[]'::jsonb,'operations','[]'::jsonb,'imports',coalesce((select jsonb_agg(file_hash) from import_batches where status='applied' and file_hash is not null),'[]')) into result;
 return result;
end $$;

create function public.worksheet_price(c numeric,m numeric,s integer,w numeric default 1) returns numeric language plpgsql immutable as $$
begin
 if c is null or m is null or c<0 or c>100000000 or m<0 or m>10000 or s not in(1,10,50,100,500,1000) or w is null or w<=0 or w<>round(w,3) then raise exception 'Revisá costo, recargo, redondeo y peso'; end if;
 if ceil(round(c,2)*(1+round(m,2)/100)/w/s)*s>100000000 then raise exception 'Precio fuera de rango'; end if;
 return ceil(round(c,2)*(1+round(m,2)/100)/w/s)*s;
end $$;

create function public.apply_admin_worksheet(p_operation_id uuid,p_revision bigint,p_command jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare kind text:=p_command->>'type'; d jsonb:=p_command->'data'; v product_variants; p products; old_op worksheet_operations; current_revision bigint; q numeric; old_q numeric; price numeric; kgprice numeric; bid bigint; cid bigint; pid uuid; vid uuid; r jsonb; target uuid; batch uuid;
begin
 if not public.is_staff() then raise exception 'Staff permission required'; end if;
 if p_operation_id is null then raise exception 'Falta identificador de operación'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_operation_id::text,0));
 select * into old_op from worksheet_operations where id=p_operation_id;
 if found then
  if old_op.actor_id<>auth.uid() or old_op.payload<>p_command then raise exception 'Identificador reutilizado con otros datos'; end if;
  return get_admin_worksheet();
 end if;
 select revision into current_revision from worksheet_clock where id for update;
 if current_revision<>p_revision then raise exception 'Los datos cambiaron. Actualizá antes de guardar.'; end if;
 if kind='import' then
  if jsonb_typeof(p_command->'rows')<>'array' or jsonb_array_length(p_command->'rows') not between 1 and 5000 then raise exception 'Filas inválidas'; end if;
  if exists(select 1 from import_batches where file_hash=p_command->>'digest' and status='applied') then raise exception 'Este archivo ya fue importado'; end if;
  insert into import_batches(file_name,file_hash,status,total_rows,uploaded_by) values('Planilla revisada.xlsx',p_command->>'digest','previewed',jsonb_array_length(p_command->'rows'),auth.uid()) returning id into batch;
  for r in select value from jsonb_array_elements(p_command->'rows') loop
   if not coalesce((r->>'resolved')::boolean,false) or not coalesce((r->>'confirmedMatch')::boolean,false) then raise exception 'Hay filas sin revisar'; end if;
   if nullif(r->>'variantId','') is not null then
    select * into v from product_variants where id=(r->>'variantId')::uuid for update;
    if not found or v.product_id<>(r->>'productId')::uuid then raise exception 'Vínculo de presentación inválido'; end if;
    pid:=v.product_id; vid:=v.id;
   else
    target:=null;
    if coalesce(r->>'targetProductId','') like 'row:%' then target:=md5(p_operation_id::text||'-product-'||substr(r->>'targetProductId',5))::uuid;
    elsif nullif(r->>'targetProductId','') is not null then target:=(r->>'targetProductId')::uuid; end if;
    pid:=coalesce(target,md5(p_operation_id::text||'-product-'||(r->>'row'))::uuid);
    if target is null then
     insert into products(id,name,slug,description,published) values(pid,r->>'name','producto-'||pid::text,nullif(r->>'description',''),false);
    elsif not exists(select 1 from products where id=target and active) then raise exception 'Importá primero la fila base del agrupamiento'; end if;
    vid:=md5(p_operation_id::text||'-variant-'||(r->>'row'))::uuid;
    insert into product_variants(id,product_id,sku,presentation) values(vid,pid,r->>'sku',r->>'label');
    q:=(r->>'stock')::numeric;
    if q is null or q<0 or q<>trunc(q) or q>1000000 then raise exception 'Stock inicial inválido'; end if;
    insert into inventory(variant_id,quantity) values(vid,q);
    insert into stock_movements(variant_id,quantity_change,reason,reference_type,reference_id,created_by) values(vid,q,'Carga inicial Excel','import',batch::text,auth.uid());
   end if;
   d:=jsonb_build_object('cost',r->'cost','markup',r->'markup','kgMarkup',r->'kgMarkup','rounding',r->'rounding','weightKg',r->'weightKg','sku',r->'sku','label',r->'label');
   price:=worksheet_price((d->>'cost')::numeric,(d->>'markup')::numeric,(d->>'rounding')::integer);
   kgprice:=case when (d->>'weightKg')::numeric>0 then worksheet_price((d->>'cost')::numeric,(d->>'kgMarkup')::numeric,(d->>'rounding')::integer,(d->>'weightKg')::numeric) else null end;
   update product_variants set sku=d->>'sku',presentation=d->>'label',package_weight_kg=(d->>'weightKg')::numeric,package_price=price,kg_price=kgprice,sells_by_kg=coalesce((r->>'sellsLoose')::boolean,false) where id=vid;
   insert into variant_costs(variant_id,purchase_cost,package_margin_percent,kg_margin_percent,rounding_step) values(vid,(d->>'cost')::numeric,(d->>'markup')::numeric,(d->>'kgMarkup')::numeric,(d->>'rounding')::integer) on conflict(variant_id) do update set purchase_cost=excluded.purchase_cost,package_margin_percent=excluded.package_margin_percent,kg_margin_percent=excluded.kg_margin_percent,rounding_step=excluded.rounding_step,updated_at=now();
   insert into price_history(variant_id,purchase_cost,package_price,kg_price,source) values(vid,(d->>'cost')::numeric,price,kgprice,'worksheet_import');
  end loop;
  update import_batches set status='applied',applied_at=now() where id=batch;
 elsif kind='product' then
  if length(trim(d->>'name')) not between 2 and 180 then raise exception 'Nombre inválido'; end if;
  select id into bid from brands where lower(name)=lower(d->>'brand') limit 1;
  select id into cid from categories where lower(name)=lower(d->>'category') limit 1;
  if nullif(trim(d->>'brand'),'') is not null and bid is null then insert into brands(name,slug) values(trim(d->>'brand'),'marca-'||p_operation_id::text) returning id into bid; end if;
  pid:=coalesce(nullif(p_command->>'id','')::uuid,p_operation_id);
  if nullif(p_command->>'id','') is null then
   insert into products(id,name,slug,description,brand_id,category_id) values(pid,d->>'name','producto-'||pid::text,d->>'description',bid,cid);
  else
   update products set name=d->>'name',description=d->>'description',brand_id=bid,category_id=cid,updated_at=now() where id=pid;
   if not found then raise exception 'Producto no encontrado'; end if;
  end if;
 elsif kind='variant' then
  pid:=(p_command->>'productId')::uuid; vid:=coalesce(nullif(p_command->>'id','')::uuid,p_operation_id);
  if not exists(select 1 from products where id=pid and active) then raise exception 'Producto no encontrado'; end if;
  price:=worksheet_price((d->>'cost')::numeric,(d->>'markup')::numeric,(d->>'rounding')::integer);
  kgprice:=case when (d->>'weightKg')::numeric>0 then worksheet_price((d->>'cost')::numeric,(d->>'kgMarkup')::numeric,(d->>'rounding')::integer,(d->>'weightKg')::numeric) else null end;
  if nullif(p_command->>'id','') is null then insert into product_variants(id,product_id,sku,presentation) values(vid,pid,d->>'sku',d->>'label'); insert into inventory(variant_id,quantity) values(vid,0); end if;
  update product_variants set sku=d->>'sku',presentation=d->>'label',package_weight_kg=(d->>'weightKg')::numeric,package_price=price,kg_price=kgprice,updated_at=now() where id=vid and product_id=pid;
  if not found then raise exception 'Presentación no encontrada'; end if;
  insert into variant_costs(variant_id,purchase_cost,package_margin_percent,kg_margin_percent,rounding_step) values(vid,(d->>'cost')::numeric,(d->>'markup')::numeric,(d->>'kgMarkup')::numeric,(d->>'rounding')::integer) on conflict(variant_id) do update set purchase_cost=excluded.purchase_cost,package_margin_percent=excluded.package_margin_percent,kg_margin_percent=excluded.kg_margin_percent,rounding_step=excluded.rounding_step,updated_at=now();
  insert into price_history(variant_id,purchase_cost,package_price,kg_price,source) values(vid,(d->>'cost')::numeric,price,kgprice,'worksheet');
  update loose_inventory set price_per_kg=kgprice,updated_at=now() where stock_group_key=(select stock_group_key from products where id=pid) and kgprice>0 and exists(select 1 from product_variants where id=vid and sells_by_kg);
 elsif kind='movement' then
  select * into v from product_variants where id=(p_command->>'variantId')::uuid and active for update;
  if not found then raise exception 'Presentación no encontrada'; end if;
  pid:=v.product_id; q:=(p_command->>'quantity')::numeric;
  if q is null or q<0 or q>1000000 or q<>round(q,3) or length(trim(p_command->>'reason'))<3 then raise exception 'Cantidad o motivo inválido'; end if;
  if p_command->>'kind'='open' then
   if q<>trunc(q) then raise exception 'Usá bolsas enteras'; end if;
   perform open_product_bags(v.id,q::integer,coalesce(nullif((select price_per_kg from loose_inventory where stock_group_key=(select stock_group_key from products where id=pid)),0),v.kg_price),p_operation_id);
  elsif p_command->>'kind'='adjust_loose' then
   perform set_loose_inventory(pid,q,coalesce(nullif((select price_per_kg from loose_inventory where stock_group_key=(select stock_group_key from products where id=pid)),0),v.kg_price));
  elsif p_command->>'kind' in('incoming','adjust_bag') then
   if q<>trunc(q) or (p_command->>'kind'='incoming' and q=0) then raise exception 'Usá bolsas enteras'; end if;
   select quantity into old_q from inventory where variant_id=v.id for update;
   q:=case when p_command->>'kind'='incoming' then old_q+q else q end;
   if q>1000000 then raise exception 'Stock fuera de rango'; end if;
   update inventory set quantity=q,updated_at=now() where variant_id=v.id;
   insert into stock_movements(variant_id,quantity_change,reason,reference_type,reference_id,created_by) values(v.id,q-old_q,p_command->>'reason','worksheet',p_operation_id::text,auth.uid());
  else raise exception 'Movimiento no admitido'; end if;
 elsif kind='loose_basis' then
  pid:=(p_command->>'productId')::uuid; vid:=nullif(p_command->>'variantId','')::uuid;
  if vid is not null then
   select * into v from product_variants where id=vid and product_id=pid and active;
   if not found or coalesce(v.package_weight_kg,0)<=0 or coalesce(v.kg_price,0)<=0 then raise exception 'Configurá peso y precio por kilo'; end if;
  elsif exists(select 1 from loose_inventory where stock_group_key=(select stock_group_key from products where id=pid) and quantity_kg>0) then raise exception 'Todavía hay stock suelto'; end if;
  update product_variants set sells_by_kg=(id=vid),updated_at=now() where product_id=pid;
  if vid is not null then update loose_inventory set price_per_kg=v.kg_price where stock_group_key=(select stock_group_key from products where id=pid); end if;
 elsif kind='publish' then
  pid:=(p_command->>'productId')::uuid;
  update products set published=(p_command->>'published')::boolean,updated_at=now() where id=pid;
 elsif kind='archive' then
  pid:=(p_command->>'productId')::uuid;
  if exists(select 1 from order_items oi join orders o on o.id=oi.order_id join product_variants v on v.id=oi.variant_id where v.product_id=pid and o.status not in('completed','cancelled')) then raise exception 'Hay pedidos pendientes'; end if;
  update products set active=not (p_command->>'archived')::boolean,published=case when (p_command->>'archived')::boolean then false else published end,updated_at=now() where id=pid;
 else raise exception 'Acción no admitida en la planilla integrada'; end if;
 insert into worksheet_operations(id,actor_id,payload) values(p_operation_id,auth.uid(),p_command);
 insert into activity_logs(category,event_type,entity_type,entity_id,title,description,metadata,actor_id) values('catalog','worksheet_'||kind,'product',coalesce(pid::text,p_operation_id::text),'Planilla: '||kind,coalesce(p_command->>'reason','Cambio desde la planilla integrada'),jsonb_build_object('operationId',p_operation_id,'command',p_command),auth.uid());
 return get_admin_worksheet();
end $$;
revoke all on function public.get_admin_worksheet(),public.apply_admin_worksheet(uuid,bigint,jsonb),public.worksheet_price(numeric,numeric,integer,numeric) from public,anon;
grant execute on function public.get_admin_worksheet(),public.apply_admin_worksheet(uuid,bigint,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
