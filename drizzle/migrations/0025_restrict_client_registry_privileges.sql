REVOKE ALL ON public.clients FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.clients FROM authenticated;
GRANT SELECT ON public.clients TO authenticated;
GRANT ALL ON public.clients TO service_role;
