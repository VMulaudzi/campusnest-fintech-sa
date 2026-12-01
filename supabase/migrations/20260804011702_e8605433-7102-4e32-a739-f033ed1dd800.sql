ALTER TABLE public.funders
  ADD COLUMN IF NOT EXISTS thrive_opt_in boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS thrive_opted_in_at timestamptz,
  ADD COLUMN IF NOT EXISTS thrive_notes text;

CREATE OR REPLACE FUNCTION public.tg_funders_thrive_stamp()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.thrive_opt_in AND (TG_OP = 'INSERT' OR COALESCE(OLD.thrive_opt_in, false) = false) THEN
    NEW.thrive_opted_in_at := COALESCE(NEW.thrive_opted_in_at, now());
  ELSIF NOT NEW.thrive_opt_in THEN
    NEW.thrive_opted_in_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS funders_thrive_stamp ON public.funders;
CREATE TRIGGER funders_thrive_stamp
BEFORE INSERT OR UPDATE ON public.funders
FOR EACH ROW EXECUTE FUNCTION public.tg_funders_thrive_stamp();

DROP POLICY IF EXISTS "funders create own org" ON public.funders;
CREATE POLICY "funders create own org" ON public.funders
FOR INSERT TO authenticated
WITH CHECK (has_role(auth.uid(), 'funder'::app_role) AND owner_user_id = auth.uid());

DROP POLICY IF EXISTS "funders update own org" ON public.funders;
CREATE POLICY "funders update own org" ON public.funders
FOR UPDATE TO authenticated
USING (has_role(auth.uid(), 'funder'::app_role) AND owner_user_id = auth.uid())
WITH CHECK (has_role(auth.uid(), 'funder'::app_role) AND owner_user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.funders TO authenticated;
GRANT ALL ON public.funders TO service_role;