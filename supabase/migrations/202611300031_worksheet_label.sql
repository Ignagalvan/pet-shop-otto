begin;
do $patch$
declare source text; needle text := ' elsif kind=''variant'' then';
begin
 select pg_get_functiondef('public.apply_admin_worksheet(uuid,bigint,jsonb)'::regprocedure) into source;
 if position(needle in source)=0 then raise exception 'No se encontró la rama de edición de presentación'; end if;
 source:=replace(source,needle,$new$
 elsif kind='variant_label' then
  if length(trim(p_command->>'label')) not between 1 and 300 then raise exception 'Ingresá un nombre de hasta 300 caracteres'; end if;
  update product_variants set presentation=trim(p_command->>'label'),updated_at=now() where id=(p_command->>'variantId')::uuid and active returning product_id into pid;
  if not found then raise exception 'Producto no encontrado'; end if;
 elsif kind='variant' then$new$);
 execute source;
end $patch$;
notify pgrst,'reload schema';
commit;
