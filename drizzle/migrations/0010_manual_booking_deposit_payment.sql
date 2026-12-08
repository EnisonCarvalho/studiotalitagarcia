ALTER TABLE public.bookings DROP CONSTRAINT bookings_deposit_cents_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_deposit_cents_check CHECK (deposit_cents >= 0 AND deposit_cents <= total_cents);

CREATE FUNCTION public.admin_create_booking(
  _service_id uuid,
  _addon_ids uuid[],
  _starts_at timestamptz,
  _name text,
  _phone text,
  _email text,
  _paid_deposit_cents integer
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  bid uuid;
  service_total integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF _paid_deposit_cents IS NULL OR _paid_deposit_cents < 0 THEN
    RAISE EXCEPTION 'invalid_deposit';
  END IF;

  bid := public.create_booking(_service_id, _addon_ids, _starts_at, _name, _phone, _email);
  SELECT total_cents INTO service_total FROM public.bookings WHERE id = bid;
  IF _paid_deposit_cents > service_total THEN
    RAISE EXCEPTION 'invalid_deposit';
  END IF;

  UPDATE public.bookings
  SET status = 'confirmed',
      hold_expires_at = NULL,
      payment_status = CASE WHEN _paid_deposit_cents > 0 THEN 'manual_paid' ELSE 'manual_unpaid' END,
      deposit_cents = _paid_deposit_cents,
      balance_cents = service_total - _paid_deposit_cents,
      paid_at = CASE WHEN _paid_deposit_cents > 0 THEN now() ELSE NULL END
  WHERE id = bid;

  INSERT INTO public.booking_events(booking_id, kind, data)
  VALUES(
    bid,
    'admin_manual_booking',
    jsonb_build_object(
      'actor_id', auth.uid(),
      'paid_deposit_cents', _paid_deposit_cents,
      'balance_cents', service_total - _paid_deposit_cents
    )
  );
  RETURN bid;
END $$;

REVOKE ALL ON FUNCTION public.admin_create_booking(uuid, uuid[], timestamptz, text, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_booking(uuid, uuid[], timestamptz, text, text, text, integer) TO authenticated;