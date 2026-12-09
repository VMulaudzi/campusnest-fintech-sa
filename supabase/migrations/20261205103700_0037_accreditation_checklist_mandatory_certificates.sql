ALTER TABLE public.accreditation_requirements ADD COLUMN IF NOT EXISTS is_mandatory boolean NOT NULL DEFAULT false;

UPDATE public.accreditation_requirements SET is_mandatory = true, category = 'Building Compliance'
 WHERE code IN ('OCC-CERT','ELEC-COC','FIRE-CERT');
UPDATE public.accreditation_requirements SET category = 'Building Compliance'
 WHERE code IN ('BLD-PLAN','ZONE-CERT');

CREATE INDEX IF NOT EXISTS accreditation_documents_requirement_idx
  ON public.accreditation_documents(application_id, requirement_id);

CREATE OR REPLACE FUNCTION public.tg_guard_mandatory_checklist_item()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _mand boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;
  SELECT is_mandatory INTO _mand FROM public.accreditation_requirements WHERE id = NEW.requirement_id;
  IF NOT coalesce(_mand, false) THEN RETURN NEW; END IF;
  IF NEW.status::text = 'not_applicable' THEN
    RAISE EXCEPTION 'This certificate is mandatory and cannot be marked N/A.';
  END IF;
  IF NEW.status::text = 'compliant' AND NOT EXISTS (
    SELECT 1 FROM public.accreditation_documents d
     WHERE d.application_id = NEW.application_id AND d.requirement_id = NEW.requirement_id
  ) THEN
    RAISE EXCEPTION 'Take a photo or upload the certificate first.';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_guard_mandatory_checklist_item ON public.accreditation_checklist_items;
CREATE TRIGGER trg_guard_mandatory_checklist_item
  BEFORE INSERT OR UPDATE OF status ON public.accreditation_checklist_items
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_mandatory_checklist_item();

CREATE OR REPLACE FUNCTION public.accreditation_missing_mandatory(_application_id uuid)
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(t ORDER BY t), '{}') FROM (
    SELECT c.title AS t
      FROM public.accreditation_applications a
      JOIN public.accreditation_scorecard_sections s ON s.scorecard_id = a.scorecard_id
      JOIN public.accreditation_scorecard_criteria c ON c.section_id = s.id AND c.is_mandatory
      LEFT JOIN public.accreditation_scores sc ON sc.application_id = a.id AND sc.criterion_id = c.id
     WHERE a.id = _application_id
       AND (sc.id IS NULL OR sc.is_not_applicable OR sc.score IS NULL OR sc.score <= 0
            OR NOT EXISTS (SELECT 1 FROM public.accreditation_documents d
                            WHERE d.application_id = a.id AND d.criterion_id = c.id))
    UNION
    SELECT r.title
      FROM public.accreditation_checklist_items i
      JOIN public.accreditation_requirements r ON r.id = i.requirement_id AND r.is_mandatory
     WHERE i.application_id = _application_id
       AND (i.status::text <> 'compliant'
            OR NOT EXISTS (SELECT 1 FROM public.accreditation_documents d
                            WHERE d.application_id = i.application_id AND d.requirement_id = i.requirement_id))
  ) x
$$;
REVOKE ALL ON FUNCTION public.accreditation_missing_mandatory(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.accreditation_missing_mandatory(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.tg_guard_accreditation_mandatory()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _missing text[];
BEGIN
  IF NEW.status::text = 'accredited' AND OLD.status::text IS DISTINCT FROM 'accredited' THEN
    _missing := public.accreditation_missing_mandatory(NEW.id);
    IF array_length(_missing, 1) > 0 THEN
      RAISE EXCEPTION 'Cannot accredit: mandatory certificates missing or without evidence — %', array_to_string(_missing, ', ');
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_guard_accreditation_mandatory ON public.accreditation_applications;
CREATE TRIGGER trg_guard_accreditation_mandatory
  BEFORE UPDATE OF status ON public.accreditation_applications
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_accreditation_mandatory();