begin;
do $patch$
declare src text; needle text;
begin
 select pg_get_functiondef('public.apply_admin_worksheet(uuid,bigint,jsonb)'::regprocedure) into src;
 -- Resolve the table alias independently of the PL/pgSQL record named v.
 src:=replace(src,'join product_variants v on v.id=oi.variant_id where v.product_id=pid','join product_variants vv on vv.id=oi.variant_id where vv.product_id=pid');
 needle:=' if kind=''import'' then';
 if position(needle in src)=0 then raise exception 'No se encontró validación de planilla'; end if;
 src:=replace(src,needle,$new$
 if kind='variant' then
  if length(trim(d->>'sku')) not between 1 and 300 or length(trim(d->>'label')) not between 1 and 300 then raise exception 'Código y presentación requeridos'; end if;
  if d->>'weightKg' is not null and ((d->>'weightKg')::numeric<=0 or (d->>'weightKg')::numeric>1000000 or (d->>'weightKg')::numeric<>round((d->>'weightKg')::numeric,3)) then raise exception 'Peso inválido'; end if;
 elsif kind='product' then
  if nullif(trim(d->>'category'),'') is not null and not exists(select 1 from categories where lower(name)=lower(d->>'category')) then raise exception 'La categoría no existe. Elegí una categoría de Productos.'; end if;
 end if;
 if kind='import' then
  for r in select value from jsonb_array_elements(p_command->'rows') loop
   if length(trim(r->>'name')) not between 1 and 300 or length(trim(r->>'sku')) not between 1 and 300 or length(trim(r->>'label')) not between 1 and 300 then raise exception 'Nombre y código requeridos en cada fila'; end if;
   if r->>'weightKg' is not null and ((r->>'weightKg')::numeric<=0 or (r->>'weightKg')::numeric>1000000 or (r->>'weightKg')::numeric<>round((r->>'weightKg')::numeric,3)) then raise exception 'Peso inválido en el Excel'; end if;
  end loop;
$new$);
 execute src;
end $patch$;
notify pgrst,'reload schema';
commit;
