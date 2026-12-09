CREATE OR REPLACE FUNCTION public.protect_booking_expiration() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'expired' AND (OLD.status IN ('confirmed','completed','cancelled') OR OLD.payment_status IN ('approved','approved_conflict','manual_paid','manual_unpaid') OR OLD.paid_at IS NOT NULL) THEN
    NEW.status := OLD.status;
    NEW.payment_status := OLD.payment_status;
    NEW.hold_expires_at := OLD.hold_expires_at;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.protect_booking_expiration() FROM public, anon, authenticated;
CREATE TRIGGER protect_booking_expiration BEFORE UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.protect_booking_expiration();

DO $$
DECLARE fn regprocedure; definition text;
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.create_booking(uuid,uuid[],timestamptz,text,text,text)'::regprocedure,'public.admin_reschedule_booking(uuid,timestamptz,text,text,text)'::regprocedure] LOOP
    definition := pg_get_functiondef(fn);
    IF position('hold_expires_at<=now()' in definition)>0 THEN
      definition := replace(definition,'hold_expires_at<=now()', 'hold_expires_at<=now() AND payment_status NOT IN (''approved'',''approved_conflict'',''manual_paid'',''manual_unpaid'') AND paid_at IS NULL');
    ELSIF position('hold_expires_at <= now()' in definition)>0 THEN
      definition := replace(definition,'hold_expires_at <= now()', 'hold_expires_at <= now() AND payment_status NOT IN (''approved'',''approved_conflict'',''manual_paid'',''manual_unpaid'') AND paid_at IS NULL');
    ELSE RAISE EXCEPTION 'expiration_clause_not_found'; END IF;
    EXECUTE definition;
  END LOOP;
  definition := pg_get_functiondef('public.get_booking_public(uuid)'::regprocedure);
  definition := replace(definition, 'b.status = ''pending'' and b.hold_expires_at <= now()', 'b.status = ''pending'' and b.hold_expires_at <= now() and b.payment_status not in (''approved'',''approved_conflict'',''manual_paid'',''manual_unpaid'') and b.paid_at is null');
  EXECUTE definition;
END $$;

CREATE OR REPLACE FUNCTION public.apply_payment_status(_booking_id uuid, _payment_id text, _mp_status text)
RETURNS public.booking_status LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.bookings;
BEGIN
  SELECT * INTO b FROM public.bookings WHERE id = _booking_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'booking_not_found'; END IF;
  IF b.status IN ('cancelled','completed') THEN RETURN b.status; END IF;
  IF _mp_status = 'approved' THEN
    IF b.status = 'confirmed' AND b.payment_status = 'approved' AND b.mp_payment_id = _payment_id THEN RETURN b.status; END IF;
    BEGIN
      UPDATE public.bookings SET status = 'confirmed', payment_status = 'approved', paid_at = coalesce(paid_at,now()), hold_expires_at = null, mp_payment_id = _payment_id WHERE id = _booking_id;
    EXCEPTION WHEN exclusion_violation THEN
      UPDATE public.bookings SET payment_status = 'approved_conflict', paid_at = coalesce(paid_at,now()), hold_expires_at = null, mp_payment_id = _payment_id WHERE id = _booking_id;
      IF b.payment_status IS DISTINCT FROM 'approved_conflict' THEN
        INSERT INTO public.booking_events(booking_id,kind,data) VALUES (_booking_id,'approved_after_conflict',jsonb_build_object('payment_id',_payment_id));
      END IF;
      RETURN b.status;
    END;
    INSERT INTO public.booking_events(booking_id,kind,data) VALUES (_booking_id,'payment_approved',jsonb_build_object('payment_id',_payment_id));
    RETURN 'confirmed';
  END IF;
  IF b.status = 'confirmed' OR b.payment_status IN ('approved','approved_conflict','manual_paid','manual_unpaid') OR b.paid_at IS NOT NULL THEN RETURN b.status; END IF;
  IF b.mp_payment_id IS NOT NULL AND b.mp_payment_id <> _payment_id THEN RETURN b.status; END IF;
  UPDATE public.bookings SET payment_status = _mp_status WHERE id = _booking_id;
  IF _mp_status IN ('rejected','cancelled','refunded','charged_back') THEN
    INSERT INTO public.booking_events(booking_id,kind,data) VALUES (_booking_id,'payment_' || _mp_status,jsonb_build_object('payment_id',_payment_id));
  END IF;
  RETURN b.status;
END $$;
REVOKE ALL ON FUNCTION public.apply_payment_status(uuid,text,text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_payment_status(uuid,text,text) TO service_role;