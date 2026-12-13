-- Additive administrative control. No deletion or backfill of existing data.
ALTER TABLE public.bookings ADD COLUMN deleted_at timestamptz;
ALTER TABLE public.bookings ADD COLUMN admin_status_override boolean NOT NULL DEFAULT false;
ALTER TABLE public.finance_entries ADD COLUMN admin_edited boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.bookings.deleted_at IS 'Recoverable administrative deletion; original booking and payment history retained.';
COMMENT ON COLUMN public.bookings.admin_status_override IS 'Manual status decisions take precedence over automated status transitions.';
COMMENT ON COLUMN public.finance_entries.admin_edited IS 'Manual ledger corrections must not be overwritten by automatic synchronization.';

CREATE FUNCTION public.guard_admin_booking_control() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF public.finance_is_admin() THEN
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status<>'expired' THEN NEW.admin_status_override:=true; END IF;
  IF NEW.deleted_at IS NOT NULL THEN NEW.status:='cancelled'; NEW.admin_status_override:=true; END IF;
 ELSE
  NEW.deleted_at:=OLD.deleted_at; NEW.admin_status_override:=OLD.admin_status_override;
  IF OLD.admin_status_override OR OLD.deleted_at IS NOT NULL THEN NEW.status:=OLD.status; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_admin_booking_control() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER bookings_admin_control BEFORE UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.guard_admin_booking_control();

CREATE OR REPLACE FUNCTION public.complete_finished_bookings() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp SET TimeZone='America/Fortaleza' AS $$
DECLARE affected integer;
BEGIN
 UPDATE public.bookings SET status='completed' WHERE status='confirmed' AND ends_at<=now() AND NOT admin_status_override AND deleted_at IS NULL;
 GET DIAGNOSTICS affected=ROW_COUNT; RETURN affected;
END $$;

CREATE OR REPLACE FUNCTION public.validate_finance_entry() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.occurred_on>(now() AT TIME ZONE 'America/Fortaleza')::date THEN RAISE EXCEPTION 'future_receipt'; END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.booking_id IS DISTINCT FROM OLD.booking_id OR NEW.kind IS DISTINCT FROM OLD.kind OR NEW.origin IS DISTINCT FROM OLD.origin THEN RAISE EXCEPTION 'immutable_entry_link'; END IF;
  NEW.admin_edited:=OLD.admin_edited;
  IF public.finance_is_admin() AND coalesce(current_setting('studio.finance_sync',true),'') IS DISTINCT FROM coalesce(NEW.booking_id::text,'') AND (to_jsonb(NEW)-'updated_at'-'admin_edited') IS DISTINCT FROM (to_jsonb(OLD)-'updated_at'-'admin_edited') THEN NEW.admin_edited:=true; END IF;
 END IF;
 IF NEW.booking_id IS NOT NULL AND NEW.kind='revenue' AND TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM public.bookings WHERE id=NEW.booking_id AND status='completed' AND deleted_at IS NULL) THEN RAISE EXCEPTION 'booking_not_completed'; END IF;
 NEW.updated_at:=now(); RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.sync_booking_revenue(_id uuid,_correct boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE previous_context text:=coalesce(current_setting('studio.finance_sync',true),'');
BEGIN
 PERFORM set_config('studio.finance_sync',_id::text,true);
 INSERT INTO public.finance_entries(booking_id,kind,description,customer_name,service_name,amount_cents,occurred_on,category,origin)
 SELECT b.id,'revenue',b.service_name,b.customer_name,b.service_name,r.amount_cents,r.received_on,coalesce(s.category,'Sem categoria'),'automatic'
 FROM public.bookings b JOIN public.booking_receipts r ON r.booking_id=b.id LEFT JOIN public.services s ON s.id=b.service_id
 WHERE b.id=_id AND b.status='completed' AND b.deleted_at IS NULL
 ON CONFLICT (booking_id) WHERE kind='revenue' AND booking_id IS NOT NULL DO UPDATE
 SET amount_cents=CASE WHEN _correct THEN excluded.amount_cents ELSE finance_entries.amount_cents END,
 occurred_on=CASE WHEN _correct THEN excluded.occurred_on ELSE finance_entries.occurred_on END,
 customer_name=excluded.customer_name,service_name=excluded.service_name,description=excluded.description,category=excluded.category
 WHERE finance_entries.deleted_at IS NULL AND finance_entries.origin='automatic' AND NOT finance_entries.admin_edited;
 PERFORM set_config('studio.finance_sync',previous_context,true);
END $$;

CREATE FUNCTION public.sync_booking_metadata_revenue() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN PERFORM public.sync_booking_revenue(NEW.id); RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.sync_booking_metadata_revenue() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER booking_metadata_revenue AFTER UPDATE OF customer_name,service_name,service_id ON public.bookings FOR EACH ROW WHEN(NEW.status='completed' AND NEW.deleted_at IS NULL) EXECUTE FUNCTION public.sync_booking_metadata_revenue();

CREATE OR REPLACE FUNCTION public.admin_attendance_action(_id uuid,_action text,_received boolean DEFAULT false,_amount_cents integer DEFAULT NULL,_received_on date DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.bookings;
BEGIN
 IF NOT public.finance_is_admin() THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT * INTO b FROM public.bookings WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'booking_not_found'; END IF;
 IF b.deleted_at IS NOT NULL AND _action<>'restore' THEN RAISE EXCEPTION 'booking_deleted'; END IF;
 IF _action IN ('reopen','restore') THEN
  IF (_action='restore' AND b.deleted_at IS NULL) OR (_action='reopen' AND b.status NOT IN ('completed','cancelled','expired')) THEN RAISE EXCEPTION 'invalid_booking_status'; END IF;
  IF EXISTS(SELECT 1 FROM public.calendar_blocks WHERE tstzrange(starts_at,ends_at,'[)') && b.period) THEN RAISE EXCEPTION 'slot_unavailable'; END IF;
  UPDATE public.bookings SET status='confirmed',deleted_at=NULL,admin_status_override=true,hold_expires_at=NULL WHERE id=_id;
 ELSIF _action IN ('cancel','delete') THEN
  UPDATE public.bookings SET status='cancelled',admin_status_override=true,deleted_at=CASE WHEN _action='delete' THEN now() ELSE deleted_at END WHERE id=_id;
 ELSIF _action IN ('complete','receive') THEN
  IF _action='receive' AND b.status<>'completed' THEN RAISE EXCEPTION 'invalid_booking_status'; END IF;
  IF _action='complete' AND b.starts_at>now() THEN RAISE EXCEPTION 'future_attendance'; END IF;
  IF _action='complete' THEN UPDATE public.bookings SET status='completed',admin_status_override=true WHERE id=_id; END IF;
  IF _received THEN
   IF _amount_cents IS NULL OR _amount_cents<=0 OR _received_on IS NULL OR _received_on>(now() AT TIME ZONE 'America/Fortaleza')::date THEN RAISE EXCEPTION 'invalid_receipt'; END IF;
   INSERT INTO public.booking_receipts(booking_id,amount_cents,received_on,confirmed_by) VALUES(_id,_amount_cents,_received_on,auth.uid())
   ON CONFLICT(booking_id) DO UPDATE SET amount_cents=excluded.amount_cents,received_on=excluded.received_on,confirmed_by=excluded.confirmed_by,confirmed_at=now();
  END IF;
 ELSE RAISE EXCEPTION 'invalid_action'; END IF;
 INSERT INTO public.booking_events(booking_id,kind,data) VALUES(_id,'admin_'||_action,jsonb_build_object('received',_received,'amount_cents',_amount_cents,'received_on',_received_on));
END $$;

CREATE OR REPLACE FUNCTION public.admin_reschedule_booking(_id uuid,_starts_at timestamptz,_name text,_phone text,_email text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.bookings; st public.settings; bh public.business_hours; ex public.calendar_exceptions; d date; o time; c time; bs time; be time; ending timestamptz; blocking timestamptz; digits text;
BEGIN
 IF NOT public.finance_is_admin() THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT * INTO b FROM public.bookings WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'booking_not_found'; END IF;
 IF b.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'booking_deleted'; END IF;
 _name:=trim(coalesce(_name,'')); _email:=lower(trim(coalesce(_email,''))); digits:=regexp_replace(coalesce(_phone,''),'\D','','g');
 IF length(_name)<2 OR length(_name)>100 THEN RAISE EXCEPTION 'invalid_name'; END IF;
 IF length(digits)<10 OR length(digits)>13 THEN RAISE EXCEPTION 'invalid_phone'; END IF;
 IF _email<>'' AND (_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(_email)>255) THEN RAISE EXCEPTION 'invalid_email'; END IF;
 IF _starts_at IS DISTINCT FROM b.starts_at THEN
  SELECT * INTO st FROM public.settings WHERE id=1;
  d:=(_starts_at AT TIME ZONE 'America/Fortaleza')::date;
  SELECT * INTO ex FROM public.calendar_exceptions WHERE day=d;
  IF FOUND THEN
   IF ex.closed THEN RAISE EXCEPTION 'slot_unavailable'; END IF; o:=ex.open_time;c:=ex.close_time;
  ELSE
   SELECT * INTO bh FROM public.business_hours WHERE weekday=extract(dow FROM d)::int;
   IF NOT FOUND OR bh.closed THEN RAISE EXCEPTION 'slot_unavailable'; END IF;
   o:=bh.open_time;c:=bh.close_time;bs:=bh.break_start;be:=bh.break_end;
  END IF;
  ending:=_starts_at+make_interval(mins=>b.duration_min);blocking:=ending+make_interval(mins=>st.buffer_min);
  IF (b.status IN ('pending','confirmed') AND _starts_at<=now()) OR (b.status='completed' AND _starts_at>now()) OR _starts_at<((d+o) AT TIME ZONE 'America/Fortaleza') OR ending>((d+c) AT TIME ZONE 'America/Fortaleza') OR mod(extract(epoch FROM (_starts_at-((d+o) AT TIME ZONE 'America/Fortaleza')))::numeric,(st.slot_step_min*60)::numeric)<>0 THEN RAISE EXCEPTION 'slot_unavailable'; END IF;
  IF bs IS NOT NULL AND tstzrange(_starts_at,ending,'[)') && tstzrange((d+bs) AT TIME ZONE 'America/Fortaleza',(d+be) AT TIME ZONE 'America/Fortaleza','[)') THEN RAISE EXCEPTION 'slot_unavailable'; END IF;
  IF EXISTS(SELECT 1 FROM public.calendar_blocks WHERE tstzrange(starts_at,ends_at,'[)') && tstzrange(_starts_at,blocking,'[)')) THEN RAISE EXCEPTION 'slot_unavailable'; END IF;
  IF EXISTS(SELECT 1 FROM public.bookings other WHERE other.id<>_id AND other.status IN ('pending','confirmed') AND (other.status<>'pending' OR other.hold_expires_at>now() OR other.payment_status IN ('approved','approved_conflict','manual_paid','manual_unpaid') OR other.paid_at IS NOT NULL) AND other.period && tstzrange(_starts_at,blocking,'[)')) THEN RAISE EXCEPTION 'slot_unavailable'; END IF;
  UPDATE public.bookings SET status='expired',payment_status='expired' WHERE status='pending' AND hold_expires_at<=now() AND payment_status NOT IN ('approved','approved_conflict','manual_paid','manual_unpaid') AND paid_at IS NULL AND NOT admin_status_override AND id<>_id;
 ELSE ending:=b.ends_at;blocking:=b.block_end;
 END IF;
 BEGIN
  UPDATE public.bookings SET starts_at=_starts_at,ends_at=ending,block_end=blocking,customer_name=_name,customer_phone=digits,customer_email=_email WHERE id=_id;
 EXCEPTION WHEN exclusion_violation THEN RAISE EXCEPTION 'slot_unavailable'; END;
 INSERT INTO public.booking_events(booking_id,kind,data) VALUES(_id,'admin_rescheduled',jsonb_build_object('actor_id',auth.uid(),'before',b.starts_at,'after',_starts_at));
END $$;

CREATE OR REPLACE FUNCTION public.finance_page(_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=public AS $$
BEGIN
 IF NOT public.finance_is_admin() THEN RAISE EXCEPTION 'forbidden'; END IF;
 RETURN jsonb_build_object(
 'entries',coalesce((SELECT jsonb_agg(t) FROM (SELECT * FROM public.finance_entries ORDER BY id LIMIT 500 OFFSET greatest(_offset,0)) t),'[]'::jsonb),
 'bookings',coalesce((SELECT jsonb_agg(t) FROM (SELECT b.id,b.service_id,b.service_name,b.customer_name,b.customer_phone,b.customer_email,b.duration_min,b.starts_at,b.ends_at,b.total_cents,b.status,b.deleted_at,b.admin_status_override,
 coalesce(s.category,'Sem categoria') AS category,
 CASE WHEN b.payment_status LIKE 'manual_%' OR EXISTS(SELECT 1 FROM public.booking_events e WHERE e.booking_id=b.id AND e.kind='admin_manual_booking') THEN 'Administrador' ELSE 'Site' END AS origin,
 coalesce(f.amount_cents,r.amount_cents) AS received_cents,coalesce(f.occurred_on,r.received_on) AS received_on,
 EXISTS(SELECT 1 FROM public.finance_entries e WHERE e.booking_id=b.id AND e.kind='revenue' AND e.deleted_at IS NOT NULL) AS revenue_deleted
 FROM public.bookings b LEFT JOIN public.services s ON s.id=b.service_id LEFT JOIN public.booking_receipts r ON r.booking_id=b.id LEFT JOIN public.finance_entries f ON f.booking_id=b.id AND f.kind='revenue' AND f.deleted_at IS NULL
 ORDER BY b.id LIMIT 500 OFFSET greatest(_offset,0)) t),'[]'::jsonb));
END $$;
-- Transactional regression fixtures; every fixture and audit entry is rolled back.
-- Never creates a pending booking, calls a payment provider, or updates a real booking.
DO $$
DECLARE actor uuid; bid uuid:=gen_random_uuid(); autoid uuid:=gen_random_uuid(); blocker uuid:=gen_random_uuid(); eid uuid; snapshot jsonb;
BEGIN
 SELECT r.user_id INTO actor FROM public.user_roles r JOIN auth.users u ON u.id=r.user_id WHERE r.role='admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'verified_admin_fixture_missing'; END IF;
 BEGIN
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  INSERT INTO public.bookings(id,service_name,customer_name,customer_phone,customer_email,starts_at,ends_at,block_end,duration_min,total_cents,deposit_cents,balance_cents,status,payment_status)
  VALUES(bid,'Isolated administrative test','Isolated test','85999999999','','2001-01-01T08:00:00-03','2001-01-01T09:00:00-03','2001-01-01T09:00:00-03',60,12999,3900,9099,'confirmed','manual_paid'),
  (autoid,'Isolated automatic test','Isolated test','85999999999','','2001-01-02T08:00:00-03','2001-01-02T09:00:00-03','2001-01-02T09:00:00-03',60,12999,0,12999,'confirmed','manual_unpaid');
  SELECT jsonb_build_object('total',total_cents,'deposit',deposit_cents,'balance',balance_cents,'payment',payment_status,'starts',starts_at,'ends',ends_at) INTO snapshot FROM public.bookings WHERE id=bid;
  PERFORM public.admin_attendance_action(bid,'complete',true,12999,'2001-01-01');
  PERFORM public.admin_attendance_action(bid,'receive',true,12999,'2001-01-01');
  IF (SELECT count(*) FROM public.finance_entries WHERE booking_id=bid AND kind='revenue')<>1 THEN RAISE EXCEPTION 'duplicate_revenue'; END IF;
  SELECT id INTO eid FROM public.finance_entries WHERE booking_id=bid AND kind='revenue';
  UPDATE public.finance_entries SET amount_cents=12499 WHERE id=eid;
  PERFORM public.admin_attendance_action(bid,'receive',true,12999,'2001-01-01');
  IF NOT EXISTS(SELECT 1 FROM public.finance_entries WHERE id=eid AND amount_cents=12499 AND admin_edited) THEN RAISE EXCEPTION 'manual_correction_overwritten'; END IF;
  UPDATE public.finance_entries SET deleted_at=now() WHERE id=eid;
  PERFORM public.admin_attendance_action(bid,'receive',true,12999,'2001-01-01');
  IF (SELECT deleted_at IS NULL FROM public.finance_entries WHERE id=eid) THEN RAISE EXCEPTION 'deleted_revenue_recreated'; END IF;
  UPDATE public.finance_entries SET deleted_at=NULL WHERE id=eid;
  PERFORM public.admin_reschedule_booking(bid,'2001-01-01T08:00:00-03','Corrected client','85999999998','');
  IF (SELECT customer_name FROM public.bookings WHERE id=bid)<>'Corrected client' THEN RAISE EXCEPTION 'completed_edit_failed'; END IF;
  PERFORM public.admin_attendance_action(bid,'reopen');
  PERFORM set_config('request.jwt.claim.sub','',true); PERFORM set_config('request.jwt.claims','{}',true);
  UPDATE public.bookings SET status='completed',admin_status_override=false WHERE id=bid;
  IF NOT EXISTS(SELECT 1 FROM public.bookings WHERE id=bid AND status='confirmed' AND admin_status_override) THEN RAISE EXCEPTION 'manual_reopen_overwritten'; END IF;
  UPDATE public.bookings SET status='completed' WHERE id=autoid;
  IF NOT EXISTS(SELECT 1 FROM public.bookings WHERE id=autoid AND status='completed' AND NOT admin_status_override) THEN RAISE EXCEPTION 'ordinary_auto_completion_blocked'; END IF;
  BEGIN
   PERFORM public.admin_attendance_action(autoid,'reopen');
   RAISE EXCEPTION 'unauthorized_action_allowed';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'forbidden' THEN RAISE; END IF; END;
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  PERFORM public.admin_attendance_action(bid,'delete');
  IF NOT EXISTS(SELECT 1 FROM public.bookings WHERE id=bid AND deleted_at IS NOT NULL AND status='cancelled') THEN RAISE EXCEPTION 'recoverable_delete_failed'; END IF;
  PERFORM set_config('request.jwt.claim.sub','',true); PERFORM set_config('request.jwt.claims','{}',true);
  UPDATE public.bookings SET status='confirmed',deleted_at=NULL WHERE id=bid;
  IF NOT EXISTS(SELECT 1 FROM public.bookings WHERE id=bid AND deleted_at IS NOT NULL AND status='cancelled') THEN RAISE EXCEPTION 'deleted_booking_recreated'; END IF;
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  INSERT INTO public.bookings(id,service_name,customer_name,customer_phone,customer_email,starts_at,ends_at,block_end,duration_min,total_cents,deposit_cents,balance_cents,status,payment_status)
  VALUES(blocker,'Isolated conflict test','Isolated test','85999999999','','2001-01-01T08:00:00-03','2001-01-01T09:00:00-03','2001-01-01T09:00:00-03',60,12999,0,12999,'confirmed','manual_unpaid');
  BEGIN
   PERFORM public.admin_attendance_action(bid,'restore');
   RAISE EXCEPTION 'conflicting_restore_allowed';
  EXCEPTION WHEN exclusion_violation THEN NULL; END;
  PERFORM public.admin_attendance_action(blocker,'complete');
  PERFORM public.admin_attendance_action(bid,'restore');
  IF NOT EXISTS(SELECT 1 FROM public.bookings WHERE id=bid AND deleted_at IS NULL AND status='confirmed') THEN RAISE EXCEPTION 'restore_failed'; END IF;
  IF snapshot IS DISTINCT FROM (SELECT jsonb_build_object('total',total_cents,'deposit',deposit_cents,'balance',balance_cents,'payment',payment_status,'starts',starts_at,'ends',ends_at) FROM public.bookings WHERE id=bid) THEN RAISE EXCEPTION 'payment_or_schedule_changed'; END IF;
  IF (SELECT count(*) FROM public.finance_entries WHERE booking_id=bid AND kind='revenue')<>1 THEN RAISE EXCEPTION 'restoration_duplicated_revenue'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.booking_events WHERE booking_id=bid AND kind='admin_delete') THEN RAISE EXCEPTION 'missing_audit_history'; END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='rollback_isolated_fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.bookings WHERE id IN (bid,autoid,blocker)) THEN RAISE EXCEPTION 'fixtures_not_rolled_back'; END IF;
END $$;
