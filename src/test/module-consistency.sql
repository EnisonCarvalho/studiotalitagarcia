-- All writes, audit rows, receipts, broadcasts and fixtures are rolled back together.
DO $$
DECLARE actor uuid; bid uuid; st public.booking_status; p text; ids uuid[]:=ARRAY[]::uuid[]; i integer; summary jsonb;
BEGIN
 SELECT r.user_id INTO actor FROM public.user_roles r JOIN auth.users u ON u.id=r.user_id WHERE r.role='admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'verified_admin_required'; END IF;
 BEGIN
  PERFORM set_config('request.jwt.claim.sub','',true);PERFORM set_config('request.jwt.claims','{}',true);
  FOR i IN 1..8 LOOP
   bid:=gen_random_uuid();ids:=array_append(ids,bid);
   INSERT INTO public.bookings(id,service_name,customer_name,customer_phone,customer_email,starts_at,ends_at,block_end,duration_min,total_cents,deposit_cents,balance_cents,status,payment_status,hold_expires_at)
   VALUES(bid,'Regression service',CASE WHEN i=8 THEN 'Other regression client' ELSE 'Regression client' END,'85988887777','',('2001-01-01T08:00:00-03'::timestamptz+i*interval '1 day'),('2001-01-01T09:00:00-03'::timestamptz+i*interval '1 day'),('2001-01-01T09:00:00-03'::timestamptz+i*interval '1 day'),60,10000,3000,7000,'expired','awaiting',now()-interval '1 minute');
  END LOOP;
  UPDATE public.bookings SET status='pending',hold_expires_at=now()+interval '15 minutes' WHERE id=ids[1];
  UPDATE public.bookings SET status='expired' WHERE id=ids[1] AND hold_expires_at<=now();
  IF (SELECT status FROM public.bookings WHERE id=ids[1])<>'pending' THEN RAISE EXCEPTION 'pending_expired_early'; END IF;
  UPDATE public.bookings SET status='pending' WHERE id=ids[2];
  UPDATE public.bookings SET status='expired',payment_status='expired' WHERE id=ids[2] AND hold_expires_at<=now();
  IF (SELECT status FROM public.bookings WHERE id=ids[2])<>'expired' THEN RAISE EXCEPTION 'unpaid_not_expired'; END IF;
  UPDATE public.bookings SET status='pending' WHERE id=ids[3];
  UPDATE public.bookings SET status='expired',payment_status='approved',paid_at='2001-01-04Z' WHERE id=ids[3];
  IF (SELECT status FROM public.bookings WHERE id=ids[3])<>'confirmed' THEN RAISE EXCEPTION 'simultaneous_approval_expired'; END IF;
  UPDATE public.bookings SET status='expired',payment_status='expired' WHERE id=ids[3];
  IF NOT EXISTS(SELECT 1 FROM public.bookings WHERE id=ids[3] AND status='confirmed' AND payment_status='approved') THEN RAISE EXCEPTION 'approved_expired'; END IF;
  UPDATE public.bookings SET status='confirmed',payment_status='manual_unpaid' WHERE id=ids[4];
  UPDATE public.bookings SET status='expired',payment_status='expired' WHERE id=ids[4];
  IF (SELECT status FROM public.bookings WHERE id=ids[4])<>'confirmed' THEN RAISE EXCEPTION 'manual_expired'; END IF;
  UPDATE public.bookings SET status='confirmed',payment_status='manual_paid' WHERE id=ids[5];
  UPDATE public.bookings SET status='expired',payment_status='expired' WHERE id=ids[5];
  IF (SELECT status FROM public.bookings WHERE id=ids[5])<>'confirmed' THEN RAISE EXCEPTION 'manual_paid_expired'; END IF;
  UPDATE public.bookings SET status='cancelled' WHERE id=ids[6];
  PERFORM public.apply_payment_status(ids[6],'fixture','approved');
  IF (SELECT status FROM public.bookings WHERE id=ids[6])<>'cancelled' THEN RAISE EXCEPTION 'cancelled_reopened'; END IF;
  UPDATE public.bookings SET status='completed' WHERE id IN(ids[7],ids[8]);
  PERFORM public.complete_finished_bookings();
  IF EXISTS(SELECT 1 FROM public.bookings WHERE id IN(ids[3],ids[4],ids[5]) AND status<>'completed') THEN RAISE EXCEPTION 'automatic_completion_failed'; END IF;
  IF EXISTS(SELECT 1 FROM public.finance_entries WHERE booking_id=ANY(ids)) THEN RAISE EXCEPTION 'retroactive_revenue_created'; END IF;
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  summary:=public.admin_clients('regression','count',0);
  IF (summary->>'total')::int<>2 THEN RAISE EXCEPTION 'shared_phone_merged_people'; END IF;
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(summary->'rows') c WHERE c->>'name'='Regression client' AND (c->>'attendance_count')::int=4 AND jsonb_array_length(c->'bookings')=4 AND (c->>'paid_cents')::int=6000) THEN RAISE EXCEPTION 'client_counts_or_paid_wrong'; END IF;
  PERFORM public.admin_attendance_action(ids[7],'receive',true,10000,'2001-01-08');
  PERFORM public.admin_attendance_action(ids[7],'receive',true,10000,'2001-01-08');
  IF (SELECT count(*) FROM public.finance_entries WHERE booking_id=ids[7])<>1 THEN RAISE EXCEPTION 'duplicate_receipt'; END IF;
  UPDATE public.finance_entries SET amount_cents=9000 WHERE booking_id=ids[7];
  PERFORM public.admin_attendance_action(ids[7],'receive',true,10000,'2001-01-08');
  IF NOT EXISTS(SELECT 1 FROM public.finance_entries WHERE booking_id=ids[7] AND amount_cents=9000 AND admin_edited) THEN RAISE EXCEPTION 'manual_finance_overwritten'; END IF;
  UPDATE public.finance_entries SET deleted_at=now() WHERE booking_id=ids[7];
  PERFORM public.admin_attendance_action(ids[7],'receive',true,10000,'2001-01-08');
  IF EXISTS(SELECT 1 FROM public.finance_entries WHERE booking_id=ids[7] AND deleted_at IS NULL) THEN RAISE EXCEPTION 'deleted_revenue_recreated'; END IF;
  PERFORM public.admin_attendance_action(ids[7],'reopen');
  PERFORM set_config('request.jwt.claim.sub','',true);PERFORM set_config('request.jwt.claims','{}',true);
  PERFORM public.complete_finished_bookings();
  IF (SELECT status FROM public.bookings WHERE id=ids[7])<>'confirmed' THEN RAISE EXCEPTION 'manual_reopen_overwritten'; END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='rollback_regression_fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.bookings WHERE id=ANY(ids)) THEN RAISE EXCEPTION 'temporary_data_remains'; END IF;
END $$;
DO $$
DECLARE actor uuid; bid uuid:=gen_random_uuid(); blocker uuid:=gen_random_uuid(); pending_id uuid:=gen_random_uuid(); snapshot jsonb; row_location text;
BEGIN
 SELECT r.user_id INTO actor FROM public.user_roles r JOIN auth.users u ON u.id=r.user_id WHERE r.role='admin' AND u.email_confirmed_at IS NOT NULL LIMIT 1;
 BEGIN
  PERFORM set_config('request.jwt.claim.sub','',true);PERFORM set_config('request.jwt.claims','{}',true);
  INSERT INTO public.bookings(id,service_name,customer_name,customer_phone,customer_email,starts_at,ends_at,block_end,duration_min,total_cents,deposit_cents,balance_cents,status,payment_status)
  VALUES(bid,'Isolated admin regression','Isolated regression','85988885555','','2001-02-01T08:00:00-03','2001-02-01T09:00:00-03','2001-02-01T09:00:00-03',60,10000,3000,7000,'confirmed','manual_paid'),
  (pending_id,'Isolated unchanged payment','Isolated regression','85988885555','','2001-02-02T08:00:00-03','2001-02-02T09:00:00-03','2001-02-02T09:00:00-03',60,10000,3000,7000,'expired','pending');
  UPDATE public.bookings SET status='pending',mp_payment_id='fixture' WHERE id=pending_id;
  SELECT ctid::text INTO row_location FROM public.bookings WHERE id=pending_id;
  PERFORM public.apply_payment_status(pending_id,'fixture','pending');
  IF (SELECT ctid::text FROM public.bookings WHERE id=pending_id)<>row_location OR EXISTS(SELECT 1 FROM public.booking_events WHERE booking_id=pending_id) THEN RAISE EXCEPTION 'unchanged_payment_wrote_again'; END IF;
  BEGIN PERFORM public.admin_attendance_action(bid,'cancel');RAISE EXCEPTION 'unauthorized_action_allowed';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'forbidden' THEN RAISE; END IF; END;
  SELECT jsonb_build_object('total',total_cents,'deposit',deposit_cents,'balance',balance_cents,'payment',payment_status,'starts',starts_at,'ends',ends_at) INTO snapshot FROM public.bookings WHERE id=bid;
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  PERFORM public.admin_attendance_action(bid,'complete');
  PERFORM public.admin_reschedule_booking(bid,'2001-02-01T08:00:00-03','Corrected regression','85988885555','');
  IF (SELECT customer_name FROM public.bookings WHERE id=bid)<>'Corrected regression' THEN RAISE EXCEPTION 'completed_edit_failed'; END IF;
  PERFORM public.admin_attendance_action(bid,'cancel');PERFORM public.admin_attendance_action(bid,'reopen');PERFORM public.admin_attendance_action(bid,'delete');
  IF NOT EXISTS(SELECT 1 FROM public.bookings WHERE id=bid AND status='cancelled' AND deleted_at IS NOT NULL AND admin_status_override) THEN RAISE EXCEPTION 'recoverable_delete_failed'; END IF;
  PERFORM set_config('request.jwt.claim.sub','',true);PERFORM set_config('request.jwt.claims','{}',true);
  UPDATE public.bookings SET status='confirmed',deleted_at=NULL,admin_status_override=false WHERE id=bid;
  IF NOT EXISTS(SELECT 1 FROM public.bookings WHERE id=bid AND status='cancelled' AND deleted_at IS NOT NULL AND admin_status_override) THEN RAISE EXCEPTION 'automation_restored_deleted'; END IF;
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  INSERT INTO public.bookings(id,service_name,customer_name,customer_phone,customer_email,starts_at,ends_at,block_end,duration_min,total_cents,deposit_cents,balance_cents,status,payment_status)
  VALUES(blocker,'Isolated conflict regression','Isolated regression','85988885555','','2001-02-01T08:00:00-03','2001-02-01T09:00:00-03','2001-02-01T09:00:00-03',60,10000,0,10000,'confirmed','manual_unpaid');
  BEGIN PERFORM public.admin_attendance_action(bid,'restore');RAISE EXCEPTION 'conflicting_restore_allowed';EXCEPTION WHEN exclusion_violation THEN NULL;END;
  PERFORM public.admin_attendance_action(blocker,'complete');PERFORM public.admin_attendance_action(bid,'restore');
  IF NOT EXISTS(SELECT 1 FROM public.bookings WHERE id=bid AND status='confirmed' AND deleted_at IS NULL AND admin_status_override) THEN RAISE EXCEPTION 'restore_failed';END IF;
  IF snapshot IS DISTINCT FROM (SELECT jsonb_build_object('total',total_cents,'deposit',deposit_cents,'balance',balance_cents,'payment',payment_status,'starts',starts_at,'ends',ends_at) FROM public.bookings WHERE id=bid) THEN RAISE EXCEPTION 'payment_or_schedule_changed';END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='rollback_admin_regression';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;END;
 IF EXISTS(SELECT 1 FROM public.bookings WHERE id IN(bid,blocker,pending_id)) THEN RAISE EXCEPTION 'temporary_data_remains';END IF;
END $$;
