ALTER TABLE public.settings ADD COLUMN festive_theme text NOT NULL DEFAULT 'original' CONSTRAINT settings_festive_theme_check CHECK (festive_theme IN ('original','christmas'));
GRANT SELECT (festive_theme) ON public.settings TO anon;
CREATE FUNCTION public.notify_public_theme_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN IF NEW.festive_theme IS DISTINCT FROM OLD.festive_theme THEN PERFORM realtime.send('{}'::jsonb, 'changed', 'studio-public-theme', false); END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.notify_public_theme_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER settings_public_theme_changed AFTER UPDATE OF festive_theme ON public.settings FOR EACH ROW EXECUTE FUNCTION public.notify_public_theme_change();