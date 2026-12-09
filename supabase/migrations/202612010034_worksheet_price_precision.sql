begin;
-- Peso markups require more precision than a manually entered percentage.
alter table public.variant_costs alter column package_margin_percent type numeric(18,10), alter column kg_margin_percent type numeric(18,10);
create or replace function public.worksheet_price(c numeric,m numeric,s integer,w numeric default 1) returns numeric language plpgsql immutable as $$
declare gross numeric;
begin
 if c is null or m is null or c<0 or c>100000000 or m<0 or m>10000 or s not in(1,10,50,100,500,1000) or w is null or w<=0 or w<>round(w,3) then raise exception 'Revisá costo, recargo, redondeo y peso'; end if;
 gross:=round(c,2)+round(round(c,2)*m/100,2);
 if ceil(gross/w/s)*s>100000000 then raise exception 'Precio fuera de rango'; end if;
 return ceil(gross/w/s)*s;
end $$;
commit;
