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
 ), email_phones AS (
  SELECT email_key,min(phone_key) AS phone_key FROM contacts WHERE email_key<>'' AND phone_key<>'' GROUP BY email_key HAVING count(DISTINCT phone_key)=1
 ), identified AS (
  SELECT c.*,CASE WHEN c.phone_key<>'' THEN 'phone:'||c.phone_key WHEN e.phone_key IS NOT NULL THEN 'phone:'||e.phone_key WHEN c.email_key<>'' THEN 'email:'||c.email_key ELSE 'name:'||c.name_key END AS client_key
  FROM contacts c LEFT JOIN email_phones e USING(email_key)
 ), unique_names AS (
  SELECT name_key,min(client_key) AS client_key FROM identified GROUP BY name_key HAVING count(DISTINCT client_key)=1
 ), attributed_finance AS (
  SELECT i.client_key,f.kind,f.amount_cents FROM identified i JOIN public.finance_entries f ON f.booking_id=i.id WHERE f.deleted_at IS NULL AND f.kind IN ('revenue','refund')
  UNION ALL
  SELECT i.client_key,'revenue',i.deposit_cents FROM identified i WHERE i.deposit_cents>0 AND (i.payment_status='manual_paid' OR (i.payment_status='approved' AND i.paid_at IS NOT NULL)) AND NOT EXISTS(SELECT 1 FROM public.finance_entries f WHERE f.booking_id=i.id AND f.kind='revenue')
  UNION ALL
  SELECT n.client_key,f.kind,f.amount_cents FROM public.finance_entries f JOIN unique_names n ON n.name_key=lower(regexp_replace(trim(f.customer_name),'\s+',' ','g')) WHERE f.booking_id IS NULL AND f.deleted_at IS NULL AND f.kind IN ('revenue','refund')
 ), paid AS (
  SELECT f.client_key,sum(CASE WHEN f.kind='revenue' THEN f.amount_cents::bigint ELSE -f.amount_cents::bigint END) AS paid_cents
  FROM attributed_finance f GROUP BY f.client_key
 ), performed AS (
  SELECT * FROM identified WHERE deleted_at IS NULL AND status='completed' AND ends_at<=now()
 ), service_counts AS (
  SELECT client_key,service_name,count(*) AS quantity FROM performed GROUP BY client_key,service_name
 ), services AS (
  SELECT client_key,jsonb_agg(jsonb_build_object('name',service_name,'quantity',quantity) ORDER BY quantity DESC,service_name) AS services FROM service_counts GROUP BY client_key
 ), stats AS (
  SELECT client_key,count(*) AS attendance_count,max(starts_at) AS last_attendance FROM performed GROUP BY client_key
 ), names AS (
  SELECT DISTINCT ON (client_key) client_key,customer_name AS name FROM identified WHERE deleted_at IS NULL OR EXISTS(SELECT 1 FROM public.finance_entries f WHERE f.booking_id=identified.id AND f.deleted_at IS NULL AND f.kind IN ('revenue','refund')) ORDER BY client_key,starts_at DESC,id
 ), filtered AS (
  SELECT n.client_key AS id,n.name,coalesce(s.attendance_count,0) AS attendance_count,coalesce(p.paid_cents,0) AS paid_cents,s.last_attendance,coalesce(v.services,'[]'::jsonb) AS services
  FROM names n LEFT JOIN stats s USING(client_key) LEFT JOIN paid p USING(client_key) LEFT JOIN services v USING(client_key)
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
COMMENT ON FUNCTION public.admin_clients(text,text,integer) IS 'Read-only verified-admin client summaries; phone/email identity, completed attendances, active revenues or recorded paid deposits (never both), less refunds; no payment inference or writes; deleted revenues suppress deposit fallback.';
