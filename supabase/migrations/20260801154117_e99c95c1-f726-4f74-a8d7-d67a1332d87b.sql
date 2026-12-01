ALTER TABLE public.universities
  ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS submitted_by uuid;

CREATE UNIQUE INDEX IF NOT EXISTS universities_name_lower_idx ON public.universities (lower(name));

CREATE OR REPLACE FUNCTION public.request_new_institution(
  _name text,
  _province text DEFAULT NULL,
  _institution_type text DEFAULT 'university'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := btrim(coalesce(_name, ''));
  v_id uuid;
  v_pending int;
BEGIN
  IF length(v_name) < 3 OR length(v_name) > 120 THEN
    RAISE EXCEPTION 'Institution name must be between 3 and 120 characters';
  END IF;

  SELECT id INTO v_id FROM public.universities WHERE lower(name) = lower(v_name) LIMIT 1;
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  SELECT count(*) INTO v_pending
  FROM public.universities
  WHERE verified = false AND created_at > now() - interval '1 day';
  IF v_pending > 100 THEN
    RAISE EXCEPTION 'Too many new institutions submitted today. Please contact support.';
  END IF;

  INSERT INTO public.universities (name, province, institution_type, verified, submitted_by)
  VALUES (
    v_name,
    nullif(btrim(coalesce(_province, '')), ''),
    CASE WHEN coalesce(_institution_type, '') IN ('university', 'tvet', 'college', 'private') THEN _institution_type ELSE 'university' END,
    false,
    auth.uid()
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_new_institution(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_new_institution(text, text, text) TO anon, authenticated;