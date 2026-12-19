CREATE OR REPLACE FUNCTION public.admin_client_options(_query text DEFAULT '',_include_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF NOT public.finance_is_admin() THEN RAISE EXCEPTION 'forbidden'; END IF;
 RETURN (
  WITH search AS (SELECT regexp_replace(coalesce(_query,''),'[^0-9]','','g') AS digits), filtered AS (
   SELECT c.id,c.name,c.phone,c.email FROM public.clients c CROSS JOIN search s
   WHERE c.id=_include_id OR strpos(lower(c.name),lower(trim(coalesce(_query,''))))>0 OR (s.digits<>'' AND c.phone LIKE '%'||s.digits||'%')
  ), page AS (SELECT * FROM filtered ORDER BY (id=_include_id) DESC,lower(name),id LIMIT 100)
  SELECT jsonb_build_object('rows',coalesce((SELECT jsonb_agg(page) FROM page),'[]'::jsonb),'total',(SELECT count(*) FROM filtered))
 );
END $$;
REVOKE ALL ON FUNCTION public.admin_client_options(text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_client_options(text,uuid) TO authenticated;
