-- Targeted database regression checks. Every attempted update is rolled back
-- within a subtransaction, including audit entries. No bookings are created.
DO $$
DECLARE bid uuid; actual public.booking_status; original_payment text;
BEGIN
  SELECT id,payment_status INTO bid,original_payment FROM public.bookings WHERE status='confirmed' AND payment_status='approved' LIMIT 1;
  IF bid IS NULL THEN RAISE EXCEPTION 'approved_fixture_missing'; END IF;
  BEGIN
    UPDATE public.bookings SET status='expired',payment_status='expired' WHERE id=bid RETURNING status INTO actual;
    IF actual <> 'confirmed' OR (SELECT payment_status FROM public.bookings WHERE id=bid) <> original_payment THEN RAISE EXCEPTION 'approved_booking_expired'; END IF;
    RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='rollback_test';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
END $$;
DO $$
DECLARE bid uuid; actual public.booking_status;
BEGIN
  SELECT id INTO bid FROM public.bookings WHERE status='confirmed' AND payment_status='manual_unpaid' LIMIT 1;
  IF bid IS NULL THEN RAISE EXCEPTION 'manual_unpaid_fixture_missing'; END IF;
  BEGIN
    UPDATE public.bookings SET status='expired',payment_status='expired' WHERE id=bid RETURNING status INTO actual;
    IF actual <> 'confirmed' THEN RAISE EXCEPTION 'manual_unpaid_booking_expired'; END IF;
    RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='rollback_test';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
END $$;
DO $$
DECLARE bid uuid; actual public.booking_status;
BEGIN
  SELECT id INTO bid FROM public.bookings WHERE status='confirmed' AND payment_status='manual_paid' LIMIT 1;
  IF bid IS NULL THEN RAISE EXCEPTION 'manual_paid_fixture_missing'; END IF;
  BEGIN
    UPDATE public.bookings SET status='expired',payment_status='expired' WHERE id=bid RETURNING status INTO actual;
    IF actual <> 'confirmed' THEN RAISE EXCEPTION 'manual_paid_booking_expired'; END IF;
    RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='rollback_test';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
END $$;
DO $$
DECLARE bid uuid; actual public.booking_status;
BEGIN
  SELECT id INTO bid FROM public.bookings WHERE status='completed' LIMIT 1;
  IF bid IS NULL THEN RAISE EXCEPTION 'completed_fixture_missing'; END IF;
  BEGIN
    UPDATE public.bookings SET status='expired',payment_status='expired' WHERE id=bid RETURNING status INTO actual;
    IF actual <> 'completed' THEN RAISE EXCEPTION 'completed_booking_expired'; END IF;
    RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='rollback_test';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
END $$;
DO $$
DECLARE bid uuid; actual public.booking_status;
BEGIN
  SELECT id INTO bid FROM public.bookings WHERE status='expired' AND payment_status='expired' AND paid_at IS NULL LIMIT 1;
  IF bid IS NULL THEN RAISE EXCEPTION 'unpaid_fixture_missing'; END IF;
  BEGIN
    UPDATE public.bookings SET status='pending',hold_expires_at=now()-interval '1 minute' WHERE id=bid;
    UPDATE public.bookings SET status='expired',payment_status='expired' WHERE id=bid AND status='pending' AND hold_expires_at<=now() AND payment_status NOT IN ('approved','approved_conflict','manual_paid','manual_unpaid') AND paid_at IS NULL RETURNING status INTO actual;
    IF actual IS DISTINCT FROM 'expired' THEN RAISE EXCEPTION 'unpaid_booking_did_not_expire'; END IF;
    RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='rollback_test';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
END $$;
DO $$
DECLARE bid uuid; actual public.booking_status;
BEGIN
  SELECT id INTO bid FROM public.bookings WHERE status='expired' AND payment_status='expired' AND paid_at IS NULL LIMIT 1;
  IF bid IS NULL THEN RAISE EXCEPTION 'pending_fixture_missing'; END IF;
  BEGIN
    UPDATE public.bookings SET status='pending',hold_expires_at=now()+interval '15 minutes' WHERE id=bid;
    UPDATE public.bookings SET status='expired',payment_status='expired' WHERE id=bid AND status='pending' AND hold_expires_at<=now() AND payment_status NOT IN ('approved','approved_conflict','manual_paid','manual_unpaid') AND paid_at IS NULL;
    SELECT status INTO actual FROM public.bookings WHERE id=bid;
    IF actual <> 'pending' THEN RAISE EXCEPTION 'pending_booking_expired_early'; END IF;
    RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='rollback_test';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
END $$;
DO $$
DECLARE bid uuid; actual public.booking_status;
BEGIN
  SELECT id INTO bid FROM public.bookings WHERE status='completed' AND ends_at<=now() LIMIT 1;
  IF bid IS NULL THEN RAISE EXCEPTION 'finished_fixture_missing'; END IF;
  BEGIN
    UPDATE public.bookings SET status='confirmed' WHERE id=bid;
    PERFORM public.complete_finished_bookings();
    SELECT status INTO actual FROM public.bookings WHERE id=bid;
    IF actual <> 'completed' THEN RAISE EXCEPTION 'automatic_completion_failed'; END IF;
    RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='rollback_test';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
END $$;
