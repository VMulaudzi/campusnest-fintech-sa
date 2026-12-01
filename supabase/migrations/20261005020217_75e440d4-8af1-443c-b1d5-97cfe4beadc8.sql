CREATE OR REPLACE FUNCTION public.tg_residence_reps_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.active AND (SELECT count(*) FROM residence_reps WHERE accommodation_id = NEW.accommodation_id AND active AND id <> NEW.id) >= 2 THEN
    RAISE EXCEPTION 'This residence already has 2 student reps. Stand one down first.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_residence_reps_limit() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS residence_reps_limit ON public.residence_reps;
CREATE TRIGGER residence_reps_limit BEFORE INSERT OR UPDATE OF active, accommodation_id ON public.residence_reps
  FOR EACH ROW EXECUTE FUNCTION public.tg_residence_reps_limit();

CREATE POLICY "student reps view residence maintenance" ON public.maintenance_requests
  FOR SELECT TO authenticated USING (is_residence_rep(accommodation_id));