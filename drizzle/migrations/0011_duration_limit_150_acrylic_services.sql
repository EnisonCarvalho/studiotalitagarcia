ALTER TABLE public.services DROP CONSTRAINT services_duration_min_check, ADD CONSTRAINT services_duration_min_check CHECK (duration_min BETWEEN 1 AND 150);
ALTER TABLE public.addons DROP CONSTRAINT addons_duration_min_check, ADD CONSTRAINT addons_duration_min_check CHECK (duration_min BETWEEN 1 AND 150);
ALTER TABLE public.bookings DROP CONSTRAINT bookings_duration_min_check, ADD CONSTRAINT bookings_duration_min_check CHECK (duration_min BETWEEN 1 AND 150);
CREATE OR REPLACE FUNCTION public.booking_quote(_service_id uuid, _addon_ids uuid[])
 RETURNS TABLE(service_name text, addons jsonb, duration_min integer, total_cents integer, deposit_cents integer, balance_cents integer)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare s public.services; a_dur int := 0; a_price int := 0; a_json jsonb := '[]'; pct int; n int;
begin
  select * into s from public.services where id = _service_id and active;
  if not found then raise exception 'service_unavailable'; end if;
  _addon_ids := coalesce(_addon_ids, '{}');
  if array_length(_addon_ids, 1) > 0 then
    if not s.allows_addons then raise exception 'addons_not_allowed'; end if;
    select count(*), coalesce(sum(duration_min),0), coalesce(sum(price_cents),0),
           coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'price_cents', price_cents, 'duration_min', duration_min) order by sort), '[]')
      into n, a_dur, a_price, a_json
      from public.addons where id = any(_addon_ids) and active;
    if n <> (select count(distinct x) from unnest(_addon_ids) x) then raise exception 'addon_unavailable'; end if;
  end if;
  if s.duration_min + a_dur > 150 then raise exception 'duration_over_limit'; end if;
  select deposit_percent into pct from public.settings where id = 1;
  service_name := s.name; addons := a_json; duration_min := s.duration_min + a_dur;
  total_cents := s.price_cents + a_price;
  deposit_cents := round(total_cents * pct / 100.0)::int;
  balance_cents := total_cents - deposit_cents;
  return next;
end $function$;
INSERT INTO public.services (name, category, price_cents, duration_min, allows_addons, sort)
SELECT v.name, 'Unhas artificiais', v.p, 150, false, v.s FROM (VALUES ('Unhas Acrílicas',12999,54),('Manutenção das Acrílicas',8999,55)) v(name,p,s)
WHERE NOT EXISTS (SELECT 1 FROM public.services x WHERE x.name = v.name);