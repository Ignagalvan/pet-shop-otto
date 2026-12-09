begin;
alter table public.loose_inventory add column pricing_variant_id uuid references public.product_variants(id);
do $patch$
declare src text; needle text;
begin
 select pg_get_functiondef('public.get_admin_worksheet()'::regprocedure) into src;
 needle:='''looseBasis'',(select v.id';
 if position(needle in src)=0 then raise exception 'No se encontró la base de precio suelto'; end if;
 src:=replace(src,'''looseBasis'',(select v.id from product_variants v where v.product_id=p.id and v.sells_by_kg and v.active order by v.created_at limit 1)', '''looseBasis'',coalesce(l.pricing_variant_id,(select v.id from product_variants v where v.product_id=p.id and v.sells_by_kg and v.active order by v.created_at limit 1))');
 execute src;
 select pg_get_functiondef('public.apply_admin_worksheet(uuid,bigint,jsonb)'::regprocedure) into src;
 src:=replace(src,'price_per_kg=kgprice,updated_at=now()', 'price_per_kg=kgprice,updated_at=now()');
 src:=replace(src,'and exists(select 1 from product_variants where id=vid and sells_by_kg)', 'and (pricing_variant_id=vid or (pricing_variant_id is null and exists(select 1 from product_variants where id=vid and sells_by_kg)))');
 src:=replace(src,'update product_variants set sells_by_kg=(id=vid),updated_at=now() where product_id=pid;', 'update product_variants set sells_by_kg=(vid is not null and package_weight_kg>0),updated_at=now() where product_id=pid;');
 src:=replace(src,'update loose_inventory set price_per_kg=v.kg_price where', 'update loose_inventory set price_per_kg=v.kg_price,pricing_variant_id=vid where');
 needle:=' elsif kind=''loose_basis'' then';
 if position(needle in src)=0 then raise exception 'No se encontró la rama de stock'; end if;
 src:=replace(src,needle,$new$
 elsif kind='order' then
  if p_command->>'channel'<>'local' then raise exception 'Los pedidos web se crean desde el checkout existente'; end if;
  select * into v from product_variants where id=(p_command->>'variantId')::uuid and active for update;
  if not found then raise exception 'Presentación no encontrada'; end if;
  select * into p from products where id=v.product_id and active;
  if not found then raise exception 'Producto no disponible'; end if;
  pid:=p.id; q:=(p_command->>'quantity')::numeric;
  if q is null or q<=0 or q>1000000 or q<>round(q,3) then raise exception 'Cantidad inválida'; end if;
  if p_command->>'mode'='bag' then
   if q<>trunc(q) then raise exception 'Usá bolsas enteras'; end if;
   select quantity into old_q from inventory where variant_id=v.id for update;
   if old_q is null or old_q<q then raise exception 'Stock cerrado insuficiente'; end if;
   price:=v.package_price;
  elsif p_command->>'mode'='loose' then
   if not v.sells_by_kg then raise exception 'Venta suelta no habilitada'; end if;
   select quantity_kg,price_per_kg into old_q,price from loose_inventory where stock_group_key=p.stock_group_key for update;
   if old_q<q then raise exception 'Kilos sueltos insuficientes'; end if;
  else raise exception 'Modalidad inválida'; end if;
  if coalesce(price,0)<=0 or round(price*q,2)>100000000 then raise exception 'Importe inválido'; end if;
  insert into orders(id,checkout_key,status,payment_method,payment_status,fulfillment_method,subtotal,total,customer_snapshot,notes)
   values(p_operation_id,p_operation_id,'completed','local','pending','retiro',round(price*q,2),round(price*q,2),'{"name":"Venta en el local","phone":"0000000000"}',coalesce(p_command->>'reason','Venta registrada desde planilla'));
  insert into order_items(order_id,variant_id,product_name,presentation,unit_price,quantity,stock_quantity_delta,loose_stock_key,loose_quantity_delta)
   values(p_operation_id,v.id,p.name,case when p_command->>'mode'='loose' then 'Suelto (kg)' else v.presentation end,price,q,case when p_command->>'mode'='bag' then q else 0 end,case when p_command->>'mode'='loose' then p.stock_group_key end,case when p_command->>'mode'='loose' then q else 0 end);
  if p_command->>'mode'='bag' then
   update inventory set quantity=quantity-q,updated_at=now() where variant_id=v.id;
   insert into stock_movements(variant_id,quantity_change,reason,reference_type,reference_id,created_by) values(v.id,-q,'Venta en el local','order',p_operation_id::text,auth.uid());
  else
   update loose_inventory set quantity_kg=quantity_kg-q,updated_at=now() where stock_group_key=p.stock_group_key;
   insert into loose_stock_movements(stock_group_key,quantity_change_kg,reason,order_id,created_by) values(p.stock_group_key,-q,'Venta en el local',p_operation_id,auth.uid());
  end if;
 elsif kind='move_variant' then
  select * into v from product_variants where id=(p_command->>'variantId')::uuid and active for update;
  if not found then raise exception 'Presentación no encontrada'; end if;
  select * into p from products where id=v.product_id for update;
  target:=(p_command->>'targetProductId')::uuid;
  if not exists(select 1 from products where id=target and active) or p.id=target then raise exception 'Destino inválido'; end if;
  if exists(select 1 from order_items where variant_id=v.id) then raise exception 'La presentación tiene pedidos; conservá su vínculo histórico'; end if;
  if exists(select 1 from loose_inventory where stock_group_key=p.stock_group_key and quantity_kg>0) then raise exception 'El origen tiene suelto. No se mezclan saldos'; end if;
  update product_variants set product_id=target,updated_at=now() where id=v.id;
  if not exists(select 1 from product_variants where product_id=p.id and active) then update products set active=false,published=false where id=p.id; end if;
  pid:=target;
 elsif kind='loose_basis' then
$new$);
 -- Price edits cannot invalidate a published item; do not change stock or payment.
 src:=replace(src,' insert into worksheet_operations(id,actor_id,payload)', $check$
 if exists(select 1 from products pr join product_variants vr on vr.product_id=pr.id where pr.published and pr.active and vr.active and vr.sells_by_package and coalesce(vr.package_price,0)<=0) then raise exception 'Un producto publicado requiere un precio válido'; end if;
 insert into worksheet_operations(id,actor_id,payload)
$check$);
 execute src;
end $patch$;
grant update(image_path,updated_at) on public.products to authenticated;
notify pgrst,'reload schema';
commit;
