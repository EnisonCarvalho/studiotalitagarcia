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
