CREATE OR REPLACE FUNCTION public.complete_finished_bookings()
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
SET timezone = 'America/Fortaleza'
AS $$
DECLARE affected integer;
BEGIN
  UPDATE public.bookings
  SET status = 'completed'
  WHERE status = 'confirmed'
    AND ends_at <= now();
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_finished_bookings() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_finished_bookings() TO service_role;

CREATE OR REPLACE FUNCTION public.apply_payment_status(_booking_id uuid, _payment_id text, _mp_status text)
RETURNS booking_status
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE b public.bookings;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'booking_not_found'; END IF;
  IF b.status IN ('confirmed', 'completed') THEN RETURN b.status; END IF;
  IF _mp_status = 'approved' THEN
    BEGIN
      UPDATE public.bookings
      SET status = 'confirmed', payment_status = 'approved', paid_at = now(), hold_expires_at = null, mp_payment_id = _payment_id
      WHERE id = _booking_id;
    EXCEPTION WHEN exclusion_violation THEN
      UPDATE public.bookings SET payment_status = 'approved_conflict' WHERE id = _booking_id;
      INSERT INTO public.booking_events(booking_id, kind, data) VALUES (_booking_id, 'approved_after_conflict', jsonb_build_object('payment_id', _payment_id));
      RETURN b.status;
    END;
    INSERT INTO public.booking_events(booking_id, kind, data) VALUES (_booking_id, 'payment_approved', jsonb_build_object('payment_id', _payment_id));
    RETURN 'confirmed';
  ELSIF _mp_status IN ('rejected', 'cancelled', 'refunded', 'charged_back') THEN
    UPDATE public.bookings SET payment_status = _mp_status WHERE id = _booking_id;
    INSERT INTO public.booking_events(booking_id, kind, data) VALUES (_booking_id, 'payment_' || _mp_status, jsonb_build_object('payment_id', _payment_id));
    RETURN b.status;
  ELSE
    UPDATE public.bookings SET payment_status = _mp_status WHERE id = _booking_id;
    RETURN b.status;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_payment_status(uuid, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_payment_status(uuid, text, text) TO service_role;

SELECT public.complete_finished_bookings();