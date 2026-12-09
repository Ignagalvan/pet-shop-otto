begin;
do $patch$
declare source text; needle text := ' elsif kind=''variant'' then';
begin
 select pg_get_functiondef('public.apply_admin_worksheet(uuid,bigint,jsonb)'::regprocedure) into source;
 if position(needle in source)=0 then raise exception 'No se encontró edición de presentación'; end if;
 source:=replace(source,needle,$new$
 elsif kind='variant_sale' then
  price:=(p_command->>'price')::numeric;
  if price is null or price<0 or price>100000000 then raise exception 'Ingresá un precio de 0 a 100.000.000'; end if;
  select * into v from product_variants where id=(p_command->>'variantId')::uuid and active for update;
  if not found then raise exception 'Producto no encontrado'; end if;
  pid:=v.product_id;
  if p_command->>'mode'='bag' then
   update product_variants set package_price=price,updated_at=now() where id=v.id;
  elsif p_command->>'mode'='loose' then
   update product_variants set kg_price=price,updated_at=now() where id=v.id;
   if v.sells_by_kg then update loose_inventory set price_per_kg=price,updated_at=now() where stock_group_key=(select stock_group_key from products where id=pid); end if;
  else raise exception 'Elegí bolsa o kilo'; end if;
  insert into price_history(variant_id,purchase_cost,package_price,kg_price,source)
   values(v.id,coalesce((select purchase_cost from variant_costs where variant_id=v.id),0),case when p_command->>'mode'='bag' then price else v.package_price end,case when p_command->>'mode'='loose' then price else v.kg_price end,'worksheet_manual_price');
 elsif kind='variant' then$new$);
 execute source;
end $patch$;
do $snapshot$
declare source text; needle text:='''actualPackagePrice'',v.package_price,';
begin
 select pg_get_functiondef('public.get_admin_worksheet()'::regprocedure) into source;
 if position(needle in source)=0 then raise exception 'No se encontró el precio de la bolsa en el libro'; end if;
 execute replace(source,needle,'''actualPackagePrice'',v.package_price,''actualKgPrice'',v.kg_price,');
end $snapshot$;
notify pgrst,'reload schema';
commit;
