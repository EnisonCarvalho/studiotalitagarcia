CREATE OR REPLACE FUNCTION public.admin_clients(_query text DEFAULT '', _sort text DEFAULT 'last', _offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
BEGIN
 IF NOT public.finance_is_admin() THEN RAISE EXCEPTION 'forbidden'; END IF;
 RETURN (
 WITH contacts AS (
  SELECT b.*, lower(regexp_replace(trim(b.customer_name),'\s+',' ','g')) AS name_key,
   lower(trim(b.customer_email)) AS email_key,
   CASE WHEN length(p.digits)=13 AND left(p.digits,2)='55' THEN substr(p.digits,3) ELSE p.digits END AS phone_key
  FROM public.bookings b CROSS JOIN LATERAL (SELECT regexp_replace(b.customer_phone,'[^0-9]','','g') AS digits) p
 ), phone_names AS (
  SELECT phone_key,count(DISTINCT name_key) AS names FROM contacts WHERE phone_key<>'' GROUP BY phone_key
 ), email_names AS (
  SELECT email_key,count(DISTINCT name_key) AS names FROM contacts WHERE email_key<>'' GROUP BY email_key
 ), email_phones AS (
  SELECT email_key,name_key,min(phone_key) AS phone_key FROM contacts WHERE email_key<>'' AND phone_key<>'' GROUP BY email_key,name_key HAVING count(DISTINCT phone_key)=1
 ), identified AS (
  SELECT c.*,CASE
   WHEN coalesce(nullif(c.phone_key,''),e.phone_key) IS NOT NULL THEN 'phone:'||coalesce(nullif(c.phone_key,''),e.phone_key)||CASE WHEN p.names>1 THEN ':name:'||c.name_key ELSE '' END
   WHEN c.email_key<>'' THEN 'email:'||c.email_key||CASE WHEN en.names>1 THEN ':name:'||c.name_key ELSE '' END
   ELSE 'booking:'||c.id END AS client_key
  FROM contacts c LEFT JOIN email_phones e USING(email_key,name_key)
  LEFT JOIN phone_names p ON p.phone_key=coalesce(nullif(c.phone_key,''),e.phone_key)
  LEFT JOIN email_names en USING(email_key)
 ), unique_names AS (
  SELECT name_key,min(client_key) AS client_key FROM identified GROUP BY name_key HAVING count(DISTINCT client_key)=1
 ), performed AS (
  SELECT * FROM identified WHERE deleted_at IS NULL AND status='completed' AND starts_at<=now()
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
  SELECT n.client_key AS id,n.name,coalesce(s.attendance_count,0) AS attendance_count,coalesce(p.paid_cents,0) AS paid_cents,s.last_attendance,coalesce(v.services,'[]'::jsonb) AS services,s.bookings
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
COMMENT ON FUNCTION public.admin_clients(text,text,integer) IS 'Read-only verified-admin client summaries; shared contacts separated by normalized name; completed unique bookings only, active revenues or recorded paid deposits (never both), less refunds; no payment inference or writes; deleted revenues suppress deposit fallback.';

-- Protect an approval written in the same statement as an expiration attempt.
CREATE OR REPLACE FUNCTION public.protect_booking_expiration() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.status='expired' AND (OLD.status IN ('confirmed','completed','cancelled') OR OLD.admin_status_override OR OLD.deleted_at IS NOT NULL OR OLD.payment_status IN ('approved','approved_conflict','manual_paid','manual_unpaid') OR OLD.paid_at IS NOT NULL OR NEW.payment_status IN ('approved','approved_conflict','manual_paid','manual_unpaid') OR NEW.paid_at IS NOT NULL) THEN
  NEW.status:=CASE WHEN OLD.status='pending' AND NOT OLD.admin_status_override AND OLD.deleted_at IS NULL AND (NEW.payment_status='approved' OR NEW.paid_at IS NOT NULL) THEN 'confirmed'::public.booking_status ELSE OLD.status END;
  IF NEW.payment_status='expired' THEN NEW.payment_status:=OLD.payment_status; END IF;
  NEW.hold_expires_at:=OLD.hold_expires_at;
 END IF;
 RETURN NEW;
END $$;

-- Data-free private doorbell; one event per statement per authorized administrator.
CREATE OR REPLACE FUNCTION public.notify_management_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE administrator uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM changed_rows) THEN RETURN NULL; END IF;
 FOR administrator IN SELECT DISTINCT r.user_id FROM public.user_roles r JOIN auth.users u ON u.id=r.user_id WHERE r.role='admin' AND u.email_confirmed_at IS NOT NULL LOOP
  PERFORM realtime.send('{}'::jsonb,'changed','studio-management:'||administrator::text,true);
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.notify_management_change() FROM PUBLIC,anon,authenticated;
CREATE POLICY "Verified administrators read own management events" ON realtime.messages FOR SELECT TO authenticated USING (public.finance_is_admin() AND realtime.topic()='studio-management:'||auth.uid()::text);
CREATE TRIGGER management_bookings_insert AFTER INSERT ON public.bookings REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_management_change();
CREATE TRIGGER management_bookings_update AFTER UPDATE ON public.bookings REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_management_change();
CREATE TRIGGER management_finance_insert AFTER INSERT ON public.finance_entries REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_management_change();
CREATE TRIGGER management_finance_update AFTER UPDATE ON public.finance_entries REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_management_change();
CREATE TRIGGER management_receipts_insert AFTER INSERT ON public.booking_receipts REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_management_change();
CREATE TRIGGER management_receipts_update AFTER UPDATE ON public.booking_receipts REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_management_change();
