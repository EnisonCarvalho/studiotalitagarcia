DROP POLICY IF EXISTS "public reads settings" ON public.settings;
CREATE POLICY "public reads booking settings" ON public.settings FOR SELECT TO anon, authenticated USING (id = 1);
REVOKE SELECT ON public.settings FROM anon;
GRANT SELECT (id, deposit_percent) ON public.settings TO anon;

DROP POLICY IF EXISTS "public reads hours" ON public.business_hours;
CREATE POLICY "public reads weekly hours" ON public.business_hours FOR SELECT TO anon, authenticated USING (weekday BETWEEN 0 AND 6);
REVOKE SELECT ON public.business_hours FROM anon;
GRANT SELECT (weekday, closed) ON public.business_hours TO anon;