-- Keep the in-app OTTO columns consistent with the exported workbook after
-- cancellations and manual stock corrections: INGRESO = STOCK + VENTAS + X KILO.
begin;
do $patch$
declare src text; before_text text;
begin
 select pg_get_functiondef('public.get_admin_worksheet()'::regprocedure) into src;
 before_text:='''incoming'',coalesce((select sum(greatest(sm.quantity_change,0)) from stock_movements sm where sm.variant_id=v.id),0)';
 if position(before_text in src)=0 then raise exception 'No se encontró el contador de ingreso';end if;
 src:=replace(src,before_text,'''incoming'',coalesce(i.quantity,0)+coalesce((select -sum(sm.quantity_change) from stock_movements sm where sm.variant_id=v.id and sm.reference_type=''order''),0)+coalesce((select -sum(sm.quantity_change) from stock_movements sm where sm.variant_id=v.id and sm.reference_type=''bag_opening''),0)');
 execute src;
end $patch$;
notify pgrst,'reload schema';
commit;
