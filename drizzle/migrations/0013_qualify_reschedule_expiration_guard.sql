DO $$ DECLARE definition text; BEGIN
 definition := pg_get_functiondef('public.admin_reschedule_booking(uuid,timestamptz,text,text,text)'::regprocedure);
 definition := replace(definition, 'b.hold_expires_at<=now() AND payment_status NOT IN (''approved'',''approved_conflict'',''manual_paid'',''manual_unpaid'') AND paid_at IS NULL', 'b.hold_expires_at<=now() AND b.payment_status NOT IN (''approved'',''approved_conflict'',''manual_paid'',''manual_unpaid'') AND b.paid_at IS NULL');
 EXECUTE definition;
END $$;