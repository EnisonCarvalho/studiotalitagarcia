CREATE FUNCTION public.finance_is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.has_role((select auth.uid()),'admin') AND EXISTS (SELECT 1 FROM auth.users WHERE id=(select auth.uid()) AND email_confirmed_at IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION public.finance_is_admin() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.finance_is_admin() TO authenticated,service_role;
CREATE TABLE public.booking_receipts (
 booking_id uuid PRIMARY KEY REFERENCES public.bookings(id),
 amount_cents integer NOT NULL CHECK(amount_cents>0),
 received_on date NOT NULL,
 confirmed_by uuid NOT NULL,
 confirmed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.finance_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 booking_id uuid REFERENCES public.bookings(id),
 kind text NOT NULL CHECK(kind IN ('revenue','expense','refund')),
 description text NOT NULL CHECK(length(trim(description)) BETWEEN 1 AND 500),
 customer_name text NOT NULL DEFAULT '',
 service_name text NOT NULL DEFAULT '',
 amount_cents integer NOT NULL CHECK(amount_cents>0),
 occurred_on date NOT NULL,
 category text NOT NULL DEFAULT 'Outros',
 note text NOT NULL DEFAULT '',
 origin text NOT NULL DEFAULT 'manual' CHECK(origin IN ('manual','automatic')),
 deleted_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX finance_one_revenue_per_booking ON public.finance_entries(booking_id) WHERE kind='revenue' AND booking_id IS NOT NULL;
CREATE INDEX finance_entries_booking_id_idx ON public.finance_entries(booking_id);
CREATE INDEX finance_entries_occurred_on_idx ON public.finance_entries(occurred_on,id);
GRANT SELECT,INSERT,UPDATE ON public.finance_entries TO authenticated;
GRANT SELECT ON public.booking_receipts TO authenticated;
GRANT ALL ON public.finance_entries,public.booking_receipts TO service_role;
REVOKE ALL ON public.finance_entries,public.booking_receipts FROM anon;
ALTER TABLE public.finance_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_receipts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Verified admins read receipts" ON public.booking_receipts FOR SELECT TO authenticated USING ((select public.finance_is_admin()));
CREATE POLICY "Verified admins read financial entries" ON public.finance_entries FOR SELECT TO authenticated USING ((select public.finance_is_admin()));
CREATE POLICY "Verified admins create financial entries" ON public.finance_entries FOR INSERT TO authenticated WITH CHECK ((select public.finance_is_admin()));
CREATE POLICY "Verified admins update financial entries" ON public.finance_entries FOR UPDATE TO authenticated USING ((select public.finance_is_admin())) WITH CHECK ((select public.finance_is_admin()));
CREATE FUNCTION public.validate_finance_entry() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.occurred_on > (now() AT TIME ZONE 'America/Fortaleza')::date THEN RAISE EXCEPTION 'future_receipt'; END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.booking_id IS DISTINCT FROM OLD.booking_id OR NEW.kind IS DISTINCT FROM OLD.kind OR NEW.origin IS DISTINCT FROM OLD.origin THEN RAISE EXCEPTION 'immutable_entry_link'; END IF;
 END IF;
 IF NEW.booking_id IS NOT NULL AND NEW.kind='revenue' AND NOT EXISTS(SELECT 1 FROM public.bookings WHERE id=NEW.booking_id AND status='completed') AND TG_OP='INSERT' THEN RAISE EXCEPTION 'booking_not_completed'; END IF;
 NEW.updated_at:=now(); RETURN NEW;
END $$;
CREATE TRIGGER validate_finance_entry BEFORE INSERT OR UPDATE ON public.finance_entries FOR EACH ROW EXECUTE FUNCTION public.validate_finance_entry();
CREATE TRIGGER audit_finance_entries AFTER INSERT OR UPDATE ON public.finance_entries FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();
CREATE TRIGGER audit_booking_receipts AFTER INSERT OR UPDATE ON public.booking_receipts FOR EACH ROW EXECUTE FUNCTION public.audit_admin_change();
CREATE FUNCTION public.sync_booking_revenue(_id uuid,_correct boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 INSERT INTO public.finance_entries(booking_id,kind,description,customer_name,service_name,amount_cents,occurred_on,category,origin)
 SELECT b.id,'revenue',b.service_name,b.customer_name,b.service_name,r.amount_cents,r.received_on,coalesce(s.category,'Sem categoria'),'automatic'
 FROM public.bookings b JOIN public.booking_receipts r ON r.booking_id=b.id LEFT JOIN public.services s ON s.id=b.service_id
 WHERE b.id=_id AND b.status='completed'
 ON CONFLICT (booking_id) WHERE kind='revenue' AND booking_id IS NOT NULL DO UPDATE SET amount_cents=excluded.amount_cents,occurred_on=excluded.occurred_on WHERE _correct AND finance_entries.deleted_at IS NULL AND finance_entries.origin='automatic';
END $$;
REVOKE ALL ON FUNCTION public.sync_booking_revenue(uuid,boolean) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.on_booking_receipt_completed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_TABLE_NAME='bookings' THEN PERFORM public.sync_booking_revenue(NEW.id);
 ELSE PERFORM public.sync_booking_revenue(NEW.booking_id,true); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER booking_completed_revenue AFTER UPDATE OF status ON public.bookings FOR EACH ROW WHEN(NEW.status='completed' AND OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION public.on_booking_receipt_completed();
CREATE TRIGGER receipt_revenue AFTER INSERT OR UPDATE ON public.booking_receipts FOR EACH ROW EXECUTE FUNCTION public.on_booking_receipt_completed();
CREATE FUNCTION public.admin_attendance_action(_id uuid,_action text,_received boolean DEFAULT false,_amount_cents integer DEFAULT NULL,_received_on date DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.bookings; BEGIN
 IF NOT public.finance_is_admin() THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT * INTO b FROM public.bookings WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'booking_not_found'; END IF;
 IF _action='reopen' THEN
  IF b.status<>'completed' THEN RAISE EXCEPTION 'invalid_booking_status'; END IF;
  UPDATE public.bookings SET status='confirmed' WHERE id=_id;
 ELSIF _action IN ('complete','receive') THEN
  IF (_action='complete' AND b.status NOT IN ('confirmed','completed')) OR (_action='receive' AND b.status<>'completed') THEN RAISE EXCEPTION 'invalid_booking_status'; END IF;
  IF _action='complete' AND b.starts_at>now() THEN RAISE EXCEPTION 'future_attendance'; END IF;
  IF _action='complete' THEN UPDATE public.bookings SET status='completed' WHERE id=_id; END IF;
  IF _received THEN
   IF _amount_cents IS NULL OR _amount_cents<=0 OR _received_on IS NULL OR _received_on>(now() AT TIME ZONE 'America/Fortaleza')::date THEN RAISE EXCEPTION 'invalid_receipt'; END IF;
   INSERT INTO public.booking_receipts(booking_id,amount_cents,received_on,confirmed_by)
   VALUES(_id,_amount_cents,_received_on,auth.uid())
   ON CONFLICT(booking_id) DO UPDATE SET amount_cents=excluded.amount_cents,received_on=excluded.received_on,confirmed_by=excluded.confirmed_by,confirmed_at=now();
  END IF;
 ELSE RAISE EXCEPTION 'invalid_action'; END IF;
 INSERT INTO public.booking_events(booking_id,kind,data) VALUES(_id,'admin_'||_action,jsonb_build_object('received',_received,'amount_cents',_amount_cents,'received_on',_received_on));
END $$;
REVOKE ALL ON FUNCTION public.admin_attendance_action(uuid,text,boolean,integer,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_attendance_action(uuid,text,boolean,integer,date) TO authenticated;
CREATE FUNCTION public.finance_page(_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=public AS $$
BEGIN
 IF NOT public.finance_is_admin() THEN RAISE EXCEPTION 'forbidden'; END IF;
 RETURN jsonb_build_object(
 'entries',coalesce((SELECT jsonb_agg(t) FROM (SELECT * FROM public.finance_entries ORDER BY id LIMIT 500 OFFSET greatest(_offset,0)) t),'[]'::jsonb),
 'bookings',coalesce((SELECT jsonb_agg(t) FROM (SELECT b.id,b.service_id,b.service_name,b.customer_name,b.starts_at,b.ends_at,b.total_cents,b.status,
 coalesce(s.category,'Sem categoria') AS category,
 CASE WHEN b.payment_status LIKE 'manual_%' OR EXISTS(SELECT 1 FROM public.booking_events e WHERE e.booking_id=b.id AND e.kind='admin_manual_booking') THEN 'Administrador' ELSE 'Site' END AS origin,
 r.amount_cents AS received_cents,r.received_on,
 EXISTS(SELECT 1 FROM public.finance_entries f WHERE f.booking_id=b.id AND f.kind='revenue' AND f.deleted_at IS NOT NULL) AS revenue_deleted
 FROM public.bookings b LEFT JOIN public.services s ON s.id=b.service_id LEFT JOIN public.booking_receipts r ON r.booking_id=b.id
 ORDER BY b.id LIMIT 500 OFFSET greatest(_offset,0)) t),'[]'::jsonb)
 );
END $$;
REVOKE ALL ON FUNCTION public.finance_page(integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.finance_page(integer) TO authenticated;
