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
      UPDATE public.bookings SET payment_status = 'approved_conflict', paid_at = coalesce(paid_at,now()), hold_expires_at = null, mp_payment_id = _payment_id WHERE id = _booking_id AND (payment_status IS DISTINCT FROM 'approved_conflict' OR paid_at IS NULL OR hold_expires_at IS NOT NULL OR mp_payment_id IS DISTINCT FROM _payment_id);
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
  IF b.payment_status IS NOT DISTINCT FROM _mp_status THEN RETURN b.status; END IF;
  UPDATE public.bookings SET payment_status = _mp_status WHERE id = _booking_id;
  IF _mp_status IN ('rejected','cancelled','refunded','charged_back') THEN
    INSERT INTO public.booking_events(booking_id,kind,data) VALUES (_booking_id,'payment_' || _mp_status,jsonb_build_object('payment_id',_payment_id));
  END IF;
  RETURN b.status;
END $$;
REVOKE ALL ON FUNCTION public.apply_payment_status(uuid,text,text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_payment_status(uuid,text,text) TO service_role;
ALTER POLICY "Verified administrators read own management events" ON realtime.messages USING ((SELECT public.finance_is_admin()) AND realtime.topic()='studio-management:'||(SELECT auth.uid())::text);
CREATE OR REPLACE FUNCTION public.notify_management_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE administrator uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM changed_rows) THEN RETURN NULL; END IF;
 IF TG_OP='UPDATE' AND NOT EXISTS(
  SELECT 1 FROM changed_rows n JOIN previous_rows o ON coalesce(to_jsonb(n)->>'id',to_jsonb(n)->>'booking_id')=coalesce(to_jsonb(o)->>'id',to_jsonb(o)->>'booking_id')
  WHERE (to_jsonb(n)-'updated_at'-'confirmed_at') IS DISTINCT FROM (to_jsonb(o)-'updated_at'-'confirmed_at')
 ) THEN RETURN NULL; END IF;
 FOR administrator IN SELECT DISTINCT r.user_id FROM public.user_roles r JOIN auth.users u ON u.id=r.user_id WHERE r.role='admin' AND u.email_confirmed_at IS NOT NULL LOOP
  PERFORM realtime.send('{}'::jsonb,'changed','studio-management:'||administrator::text,true);
 END LOOP;
 RETURN NULL;
END $$;
DROP TRIGGER management_bookings_update ON public.bookings;
DROP TRIGGER management_finance_update ON public.finance_entries;
DROP TRIGGER management_receipts_update ON public.booking_receipts;
CREATE TRIGGER management_bookings_update AFTER UPDATE ON public.bookings REFERENCING NEW TABLE AS changed_rows OLD TABLE AS previous_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_management_change();
CREATE TRIGGER management_finance_update AFTER UPDATE ON public.finance_entries REFERENCING NEW TABLE AS changed_rows OLD TABLE AS previous_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_management_change();
CREATE TRIGGER management_receipts_update AFTER UPDATE ON public.booking_receipts REFERENCING NEW TABLE AS changed_rows OLD TABLE AS previous_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_management_change();
DO $$
DECLARE definition text;
BEGIN
 definition:=pg_get_functiondef('public.get_booking_public(uuid)'::regprocedure);
 definition:=replace(definition,'b.status = ''pending'' and b.hold_expires_at <= now()','b.status = ''pending'' and NOT b.admin_status_override and b.deleted_at IS NULL and b.hold_expires_at <= now()');
 EXECUTE definition;
END $$;
