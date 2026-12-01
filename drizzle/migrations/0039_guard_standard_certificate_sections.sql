CREATE OR REPLACE FUNCTION public.tg_guard_standard_section()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.accreditation_scorecard_criteria c
              WHERE c.section_id = OLD.id AND c.standard_code IS NOT NULL)
     AND EXISTS (SELECT 1 FROM public.accreditation_scorecards s WHERE s.id = OLD.scorecard_id) THEN
    RAISE EXCEPTION 'This section holds the standard certificates and cannot be deleted.';
  END IF;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS trg_guard_standard_section ON public.accreditation_scorecard_sections;
CREATE TRIGGER trg_guard_standard_section BEFORE DELETE ON public.accreditation_scorecard_sections
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_standard_section();