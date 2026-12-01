
ALTER TABLE public.accreditation_scorecards
  ADD COLUMN IF NOT EXISTS university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS accreditation_scorecards_university_id_idx
  ON public.accreditation_scorecards (university_id);

CREATE OR REPLACE FUNCTION public.tg_attach_scorecard_before_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _sc_id uuid;
  _university_id uuid;
BEGIN
  IF NEW.scorecard_id IS NULL THEN
    SELECT c.university_id INTO _university_id
    FROM public.accommodations a
    JOIN public.campuses c ON c.id = a.campus_id
    WHERE a.id = NEW.accommodation_id;

    IF _university_id IS NOT NULL THEN
      SELECT id INTO _sc_id
      FROM public.accreditation_scorecards
      WHERE is_active = true AND university_id = _university_id
      ORDER BY created_at DESC LIMIT 1;
    END IF;

    IF _sc_id IS NULL THEN
      SELECT id INTO _sc_id
      FROM public.accreditation_scorecards
      WHERE is_active = true AND university_id IS NULL
      ORDER BY created_at DESC LIMIT 1;
    END IF;

    IF _sc_id IS NULL THEN
      SELECT id INTO _sc_id
      FROM public.accreditation_scorecards
      WHERE is_active = true
      ORDER BY created_at DESC LIMIT 1;
    END IF;

    IF _sc_id IS NOT NULL THEN NEW.scorecard_id := _sc_id; END IF;
  END IF;
  RETURN NEW;
END;
$function$;
