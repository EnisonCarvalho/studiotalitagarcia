-- Permanent client UUIDs. Existing booking, payment and financial values are not changed.
CREATE TABLE public.clients (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL,
 phone text NOT NULL,
 email text NOT NULL DEFAULT '',
 normalized_name text NOT NULL,
 normalized_phone text NOT NULL,
 normalized_email text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.clients TO authenticated;
GRANT ALL ON public.clients TO service_role;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Verified admins read clients" ON public.clients FOR SELECT TO authenticated USING ((SELECT public.finance_is_admin()));
CREATE INDEX clients_identity_idx ON public.clients(normalized_name,normalized_phone,normalized_email);
CREATE INDEX clients_name_idx ON public.clients(lower(name),id);
ALTER TABLE public.bookings ADD COLUMN client_id uuid REFERENCES public.clients(id);
CREATE INDEX bookings_client_id_idx ON public.bookings(client_id);
COMMENT ON COLUMN public.bookings.client_id IS 'Permanent client identity; contact names and phone numbers are not identity keys.';

CREATE FUNCTION public.resolve_client_id(_name text,_phone text,_email text,_allow_match boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE normalized text:=lower(regexp_replace(trim(coalesce(_name,'')),'\s+',' ','g'));
 digits text:=regexp_replace(coalesce(_phone,''),'[^0-9]','','g');
 email_key text:=lower(trim(coalesce(_email,'')));
 matches integer;
 matched uuid;
 created uuid;
BEGIN
 IF length(digits)=13 AND left(digits,2)='55' THEN digits:=substr(digits,3); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(normalized||'|'||digits||'|'||email_key,20261219));
 IF _allow_match THEN
  SELECT count(*),min(id::text)::uuid INTO matches,matched FROM public.clients c
  WHERE c.normalized_name=normalized AND c.normalized_phone=digits AND c.normalized_email=email_key;
  IF matches=1 THEN RETURN matched; END IF;
 END IF;
 INSERT INTO public.clients(name,phone,email,normalized_name,normalized_phone,normalized_email)
 VALUES(trim(_name),digits,email_key,normalized,digits,email_key) RETURNING id INTO created;
 RETURN created;
END $$;
REVOKE ALL ON FUNCTION public.resolve_client_id(text,text,text,boolean) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.assign_booking_client() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.client_id IS NULL THEN
  NEW.client_id:=public.resolve_client_id(NEW.customer_name,NEW.customer_phone,NEW.customer_email,true);
 ELSIF NOT EXISTS(SELECT 1 FROM public.clients WHERE id=NEW.client_id) THEN
  RAISE EXCEPTION 'invalid_client';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.assign_booking_client() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER bookings_assign_client BEFORE INSERT ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.assign_booking_client();

-- Backfill only the new nullable link. Ambiguous identities become separate clients.
CREATE TEMP TABLE client_backfill(booking_id uuid PRIMARY KEY,client_id uuid NOT NULL) ON COMMIT DROP;
DO $$
DECLARE b record; linked uuid;
BEGIN
 FOR b IN SELECT id,customer_name,customer_phone,customer_email FROM public.bookings ORDER BY created_at,id LOOP
  linked:=public.resolve_client_id(b.customer_name,b.customer_phone,b.customer_email,true);
  INSERT INTO client_backfill(booking_id,client_id) VALUES(b.id,linked);
 END LOOP;
END $$;
UPDATE public.bookings b SET client_id=f.client_id FROM client_backfill f WHERE f.booking_id=b.id AND b.client_id IS NULL;

CREATE OR REPLACE FUNCTION public.admin_client_options(_query text DEFAULT '',_include_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
 WITH filtered AS (
  SELECT c.id,c.name,c.phone,c.email FROM public.clients c
  WHERE public.finance_is_admin() AND (c.id=_include_id OR strpos(lower(c.name),lower(trim(coalesce(_query,''))))>0 OR c.phone LIKE '%'||regexp_replace(coalesce(_query,''),'[^0-9]','','g')||'%')
 ), page AS (SELECT * FROM filtered ORDER BY (id=_include_id) DESC,lower(name),id LIMIT 100)
 SELECT CASE WHEN public.finance_is_admin() THEN jsonb_build_object('rows',coalesce((SELECT jsonb_agg(page) FROM page),'[]'::jsonb),'total',(SELECT count(*) FROM filtered)) ELSE '{}'::jsonb END;
$$;
REVOKE ALL ON FUNCTION public.admin_client_options(text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_client_options(text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_clients(_query text DEFAULT '',_sort text DEFAULT 'last',_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF NOT public.finance_is_admin() THEN RAISE EXCEPTION 'forbidden'; END IF;
 RETURN (
 WITH performed AS (
  SELECT b.id,b.client_id AS client_key,b.customer_name,b.service_name,b.starts_at,b.status,b.deposit_cents,b.payment_status,b.paid_at
  FROM public.bookings b WHERE b.deleted_at IS NULL AND b.status='completed' AND b.starts_at<=now() AND b.client_id IS NOT NULL
 ), unique_names AS (
  SELECT c.normalized_name AS name_key,min(c.id::text)::uuid AS client_key FROM public.clients c JOIN performed p ON p.client_key=c.id
  GROUP BY c.normalized_name HAVING count(DISTINCT c.id)=1
 ), attributed_finance AS (
  SELECT i.client_key,f.kind,f.amount_cents FROM performed i JOIN public.finance_entries f ON f.booking_id=i.id WHERE f.deleted_at IS NULL AND f.kind IN ('revenue','refund')
  UNION ALL
  SELECT i.client_key,'revenue',i.deposit_cents FROM performed i WHERE i.deposit_cents>0 AND (i.payment_status='manual_paid' OR (i.payment_status='approved' AND i.paid_at IS NOT NULL)) AND NOT EXISTS(SELECT 1 FROM public.finance_entries f WHERE f.booking_id=i.id AND f.kind='revenue')
  UNION ALL
  SELECT n.client_key,f.kind,f.amount_cents FROM public.finance_entries f JOIN unique_names n ON n.name_key=lower(regexp_replace(trim(f.customer_name),'\s+',' ','g')) WHERE f.booking_id IS NULL AND f.deleted_at IS NULL AND f.kind IN ('revenue','refund')
 ), paid AS (
  SELECT f.client_key,sum(CASE WHEN f.kind='revenue' THEN f.amount_cents::bigint ELSE -f.amount_cents::bigint END) AS paid_cents
  FROM attributed_finance f GROUP BY f.client_key
 ), service_counts AS (
  SELECT client_key,service_name,count(*) AS quantity FROM performed GROUP BY client_key,service_name
 ), services AS (
  SELECT client_key,jsonb_agg(jsonb_build_object('name',service_name,'quantity',quantity) ORDER BY quantity DESC,service_name) AS services FROM service_counts GROUP BY client_key
 ), stats AS (
  SELECT client_key,count(*) AS attendance_count,max(starts_at) AS last_attendance,jsonb_agg(jsonb_build_object('id',id,'service_name',service_name,'starts_at',starts_at,'status',status) ORDER BY starts_at DESC,id) AS bookings FROM performed GROUP BY client_key
 ), names AS (
  SELECT DISTINCT ON (client_key) client_key,customer_name AS name FROM performed ORDER BY client_key,starts_at DESC,id
 ), filtered AS (
  SELECT n.client_key::text AS id,n.name,s.attendance_count,coalesce(p.paid_cents,0) AS paid_cents,s.last_attendance,coalesce(v.services,'[]'::jsonb) AS services,s.bookings
  FROM names n JOIN stats s USING(client_key) LEFT JOIN paid p USING(client_key) LEFT JOIN services v USING(client_key)
  WHERE strpos(lower(n.name),lower(trim(coalesce(_query,''))))>0
 ), page AS (
  SELECT * FROM filtered ORDER BY
   CASE WHEN _sort='count' THEN attendance_count END DESC NULLS LAST,
   CASE WHEN _sort='paid' THEN paid_cents END DESC NULLS LAST,
   CASE WHEN _sort NOT IN ('count','paid') THEN last_attendance END DESC NULLS LAST,
   lower(name),id LIMIT 50 OFFSET greatest(_offset,0)
 ) SELECT jsonb_build_object('rows',coalesce((SELECT jsonb_agg(page) FROM page),'[]'::jsonb),'total',(SELECT count(*) FROM filtered))
 );
END $$;
REVOKE ALL ON FUNCTION public.admin_clients(text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_clients(text,text,integer) TO authenticated;
COMMENT ON FUNCTION public.admin_clients(text,text,integer) IS 'Read-only verified-admin summaries grouped only by permanent client UUID; completed unique nondeleted bookings, active revenues or recorded paid deposits (never both), less refunds; ambiguous identities remain separate.';

-- The public six-argument booking function keeps its existing API and safe unique matching.
CREATE OR REPLACE FUNCTION public.create_booking(_service_id uuid,_addon_ids uuid[],_starts_at timestamptz,_name text,_phone text,_email text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN RETURN public.create_booking(_service_id,_addon_ids,_starts_at,_name,_phone,_email,NULL); END $$;
REVOKE ALL ON FUNCTION public.create_booking(uuid,uuid[],timestamptz,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_booking(uuid,uuid[],timestamptz,text,text,text) TO anon,authenticated;

CREATE FUNCTION public.create_booking(_service_id uuid,_addon_ids uuid[],_starts_at timestamptz,_name text,_phone text,_email text,_client_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
declare q record; st public.settings; new_id uuid; local_day date; digits text;
begin
  _name := trim(coalesce(_name, '')); _email := lower(trim(coalesce(_email, '')));
  digits := regexp_replace(coalesce(_phone, ''), '\D', '', 'g');
  if length(_name) < 2 or length(_name) > 100 then raise exception 'invalid_name'; end if;
  if length(digits) < 10 or length(digits) > 13 then raise exception 'invalid_phone'; end if;
  if _email <> '' and (_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(_email) > 255) then raise exception 'invalid_email'; end if;
  select * into q from public.booking_quote(_service_id, _addon_ids);
  select * into st from public.settings where id = 1;
  update public.bookings set status = 'expired', payment_status = 'expired'
   where status = 'pending' and hold_expires_at <= now() AND payment_status NOT IN ('approved','approved_conflict','manual_paid','manual_unpaid') AND paid_at IS NULL;
  local_day := (_starts_at at time zone 'America/Fortaleza')::date;
  if not exists (select 1 from public.available_slots(_service_id, _addon_ids, local_day) s where s = _starts_at) then
    raise exception 'slot_unavailable';
  end if;
  begin
    insert into public.bookings(service_id, service_name, addons, customer_name, customer_phone, customer_email, client_id,
      starts_at, ends_at, block_end, duration_min, total_cents, deposit_cents, balance_cents, hold_expires_at)
    values (_service_id, q.service_name, q.addons, _name, digits, _email, _client_id,
      _starts_at, _starts_at + make_interval(mins => q.duration_min),
      _starts_at + make_interval(mins => q.duration_min + st.buffer_min),
      q.duration_min, q.total_cents, q.deposit_cents, q.balance_cents, now() + make_interval(mins => st.hold_minutes))
    returning id into new_id;
  exception when exclusion_violation then raise exception 'slot_unavailable'; end;
  insert into public.booking_events(booking_id, kind) values (new_id, 'hold_created');
  return new_id;
end $$;
REVOKE ALL ON FUNCTION public.create_booking(uuid,uuid[],timestamptz,text,text,text,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.admin_create_booking(_service_id uuid,_addon_ids uuid[],_starts_at timestamptz,_name text,_phone text,_email text,_paid_deposit_cents integer)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN RETURN public.admin_create_booking(_service_id,_addon_ids,_starts_at,_name,_phone,_email,_paid_deposit_cents,NULL); END $$;
REVOKE ALL ON FUNCTION public.admin_create_booking(uuid,uuid[],timestamptz,text,text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_create_booking(uuid,uuid[],timestamptz,text,text,text,integer) TO authenticated;

CREATE FUNCTION public.admin_create_booking(_service_id uuid,_addon_ids uuid[],_starts_at timestamptz,_name text,_phone text,_email text,_paid_deposit_cents integer,_client_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE bid uuid; service_total integer; linked uuid;
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF _paid_deposit_cents IS NULL OR _paid_deposit_cents<0 THEN RAISE EXCEPTION 'invalid_deposit'; END IF;
 IF _client_id IS NULL THEN linked:=public.resolve_client_id(_name,_phone,_email,false);
 ELSE SELECT id INTO linked FROM public.clients WHERE id=_client_id; IF NOT FOUND THEN RAISE EXCEPTION 'invalid_client'; END IF; END IF;
 bid:=public.create_booking(_service_id,_addon_ids,_starts_at,_name,_phone,_email,linked);
 SELECT total_cents INTO service_total FROM public.bookings WHERE id=bid;
 IF _paid_deposit_cents>service_total THEN RAISE EXCEPTION 'invalid_deposit'; END IF;
 UPDATE public.bookings SET status='confirmed',hold_expires_at=NULL,payment_status=CASE WHEN _paid_deposit_cents>0 THEN 'manual_paid' ELSE 'manual_unpaid' END,deposit_cents=_paid_deposit_cents,balance_cents=service_total-_paid_deposit_cents,paid_at=CASE WHEN _paid_deposit_cents>0 THEN now() ELSE NULL END WHERE id=bid;
 INSERT INTO public.booking_events(booking_id,kind,data) VALUES(bid,'admin_manual_booking',jsonb_build_object('actor_id',auth.uid(),'paid_deposit_cents',_paid_deposit_cents,'balance_cents',service_total-_paid_deposit_cents,'client_id',linked));
 RETURN bid;
END $$;
REVOKE ALL ON FUNCTION public.admin_create_booking(uuid,uuid[],timestamptz,text,text,text,integer,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_create_booking(uuid,uuid[],timestamptz,text,text,text,integer,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_reschedule_booking(_id uuid,_starts_at timestamptz,_name text,_phone text,_email text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN PERFORM public.admin_reschedule_booking(_id,_starts_at,_name,_phone,_email,NULL,false); END $$;
REVOKE ALL ON FUNCTION public.admin_reschedule_booking(uuid,timestamptz,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_reschedule_booking(uuid,timestamptz,text,text,text) TO authenticated;

CREATE FUNCTION public.admin_reschedule_booking(_id uuid,_starts_at timestamptz,_name text,_phone text,_email text,_client_id uuid,_create_client boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.bookings; st public.settings; bh public.business_hours; ex public.calendar_exceptions; d date; o time; c time; bs time; be time; ending timestamptz; blocking timestamptz; digits text; linked uuid;
BEGIN
 IF NOT public.finance_is_admin() THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT * INTO b FROM public.bookings WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'booking_not_found'; END IF;
 IF b.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'booking_deleted'; END IF;
 _name:=trim(coalesce(_name,'')); _email:=lower(trim(coalesce(_email,''))); digits:=regexp_replace(coalesce(_phone,''),'\D','','g');
 IF length(_name)<2 OR length(_name)>100 THEN RAISE EXCEPTION 'invalid_name'; END IF;
 IF length(digits)<10 OR length(digits)>13 THEN RAISE EXCEPTION 'invalid_phone'; END IF;
 IF _email<>'' AND (_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(_email)>255) THEN RAISE EXCEPTION 'invalid_email'; END IF;
 linked:=b.client_id;
 IF _create_client THEN linked:=public.resolve_client_id(_name,_phone,_email,false);
 ELSIF _client_id IS NOT NULL THEN SELECT id INTO linked FROM public.clients WHERE id=_client_id; IF NOT FOUND THEN RAISE EXCEPTION 'invalid_client'; END IF; END IF;
 IF _starts_at IS DISTINCT FROM b.starts_at THEN
  SELECT * INTO st FROM public.settings WHERE id=1;
  d:=(_starts_at AT TIME ZONE 'America/Fortaleza')::date;
  SELECT * INTO ex FROM public.calendar_exceptions WHERE day=d;
  IF FOUND THEN IF ex.closed THEN RAISE EXCEPTION 'slot_unavailable'; END IF; o:=ex.open_time;c:=ex.close_time;
  ELSE SELECT * INTO bh FROM public.business_hours WHERE weekday=extract(dow FROM d)::int;
   IF NOT FOUND OR bh.closed THEN RAISE EXCEPTION 'slot_unavailable'; END IF; o:=bh.open_time;c:=bh.close_time;bs:=bh.break_start;be:=bh.break_end; END IF;
  ending:=_starts_at+make_interval(mins=>b.duration_min);blocking:=ending+make_interval(mins=>st.buffer_min);
  IF (b.status IN ('pending','confirmed') AND _starts_at<=now()) OR (b.status='completed' AND _starts_at>now()) OR _starts_at<((d+o) AT TIME ZONE 'America/Fortaleza') OR ending>((d+c) AT TIME ZONE 'America/Fortaleza') OR mod(extract(epoch FROM (_starts_at-((d+o) AT TIME ZONE 'America/Fortaleza')))::numeric,(st.slot_step_min*60)::numeric)<>0 THEN RAISE EXCEPTION 'slot_unavailable'; END IF;
  IF bs IS NOT NULL AND tstzrange(_starts_at,ending,'[)') && tstzrange((d+bs) AT TIME ZONE 'America/Fortaleza',(d+be) AT TIME ZONE 'America/Fortaleza','[)') THEN RAISE EXCEPTION 'slot_unavailable'; END IF;
  IF EXISTS(SELECT 1 FROM public.calendar_blocks WHERE tstzrange(starts_at,ends_at,'[)') && tstzrange(_starts_at,blocking,'[)')) THEN RAISE EXCEPTION 'slot_unavailable'; END IF;
  IF EXISTS(SELECT 1 FROM public.bookings other WHERE other.id<>_id AND other.status IN ('pending','confirmed') AND (other.status<>'pending' OR other.hold_expires_at>now() OR other.payment_status IN ('approved','approved_conflict','manual_paid','manual_unpaid') OR other.paid_at IS NOT NULL) AND other.period && tstzrange(_starts_at,blocking,'[)')) THEN RAISE EXCEPTION 'slot_unavailable'; END IF;
  UPDATE public.bookings SET status='expired',payment_status='expired' WHERE status='pending' AND hold_expires_at<=now() AND payment_status NOT IN ('approved','approved_conflict','manual_paid','manual_unpaid') AND paid_at IS NULL AND NOT admin_status_override AND id<>_id;
 ELSE ending:=b.ends_at;blocking:=b.block_end; END IF;
 BEGIN UPDATE public.bookings SET starts_at=_starts_at,ends_at=ending,block_end=blocking,customer_name=_name,customer_phone=digits,customer_email=_email,client_id=linked WHERE id=_id;
 EXCEPTION WHEN exclusion_violation THEN RAISE EXCEPTION 'slot_unavailable'; END;
 INSERT INTO public.booking_events(booking_id,kind,data) VALUES(_id,'admin_rescheduled',jsonb_build_object('actor_id',auth.uid(),'before',b.starts_at,'after',_starts_at,'client_id',linked));
END $$;
REVOKE ALL ON FUNCTION public.admin_reschedule_booking(uuid,timestamptz,text,text,text,uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_reschedule_booking(uuid,timestamptz,text,text,text,uuid,boolean) TO authenticated;

-- Include the UUID when editing from Attendance; no financial value is recalculated.
CREATE OR REPLACE FUNCTION public.finance_page(_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=public AS $$
BEGIN
 IF NOT public.finance_is_admin() THEN RAISE EXCEPTION 'forbidden'; END IF;
 RETURN jsonb_build_object(
 'entries',coalesce((SELECT jsonb_agg(t) FROM (SELECT * FROM public.finance_entries ORDER BY id LIMIT 500 OFFSET greatest(_offset,0)) t),'[]'::jsonb),
 'bookings',coalesce((SELECT jsonb_agg(t) FROM (SELECT b.id,b.client_id,b.service_id,b.service_name,b.customer_name,b.customer_phone,b.customer_email,b.duration_min,b.starts_at,b.ends_at,b.total_cents,b.status,b.deleted_at,b.admin_status_override,
 coalesce(s.category,'Sem categoria') AS category,
 CASE WHEN b.payment_status LIKE 'manual_%' OR EXISTS(SELECT 1 FROM public.booking_events e WHERE e.booking_id=b.id AND e.kind='admin_manual_booking') THEN 'Administrador' ELSE 'Site' END AS origin,
 coalesce(f.amount_cents,r.amount_cents) AS received_cents,coalesce(f.occurred_on,r.received_on) AS received_on,
 EXISTS(SELECT 1 FROM public.finance_entries e WHERE e.booking_id=b.id AND e.kind='revenue' AND e.deleted_at IS NOT NULL) AS revenue_deleted
 FROM public.bookings b LEFT JOIN public.services s ON s.id=b.service_id LEFT JOIN public.booking_receipts r ON r.booking_id=b.id LEFT JOIN public.finance_entries f ON f.booking_id=b.id AND f.kind='revenue' AND f.deleted_at IS NULL
 ORDER BY b.id LIMIT 500 OFFSET greatest(_offset,0)) t),'[]'::jsonb));
END $$;
CREATE TRIGGER audit_clients AFTER UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();
