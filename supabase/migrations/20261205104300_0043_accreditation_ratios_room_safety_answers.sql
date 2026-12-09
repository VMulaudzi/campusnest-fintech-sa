ALTER TABLE public.accreditation_requirements
  ADD COLUMN IF NOT EXISTS answer_type text NOT NULL DEFAULT 'status',
  ADD COLUMN IF NOT EXISTS ratio_students_per_unit numeric,
  ADD COLUMN IF NOT EXISTS min_value numeric,
  ADD COLUMN IF NOT EXISTS unit_label text;

ALTER TABLE public.accreditation_requirements
  ADD CONSTRAINT accreditation_requirements_answer_type_chk
  CHECK (answer_type IN ('status','yes_no','ratio','minimum'));
ALTER TABLE public.accreditation_requirements
  ADD CONSTRAINT accreditation_requirements_answer_fields_chk
  CHECK (
    (answer_type <> 'ratio' OR (ratio_students_per_unit IS NOT NULL AND ratio_students_per_unit > 0))
    AND (answer_type <> 'minimum' OR (min_value IS NOT NULL AND min_value > 0))
  );

COMMENT ON COLUMN public.accreditation_requirements.answer_type IS 'status = Compliant/Non-compliant/N/A; yes_no = Yes/No only; ratio = units provided vs students (ratio_students_per_unit); minimum = measured value >= min_value';
COMMENT ON COLUMN public.accreditation_requirements.ratio_students_per_unit IS 'NSFAS ratio: at most this many students per unit (e.g. 5 = 1 shower per 5 students)';
COMMENT ON COLUMN public.accreditation_requirements.min_value IS 'Minimum measured value for answer_type minimum (e.g. 14 m2)';

ALTER TABLE public.accreditation_checklist_items
  ADD COLUMN IF NOT EXISTS provided_value numeric;
ALTER TABLE public.accreditation_checklist_items
  ADD CONSTRAINT accreditation_checklist_items_provided_value_chk CHECK (provided_value IS NULL OR provided_value >= 0);
COMMENT ON COLUMN public.accreditation_checklist_items.provided_value IS 'Ratio items: number of units the residence provides. Minimum items: measured value.';

ALTER TABLE public.accreditation_applications
  ADD COLUMN IF NOT EXISTS student_count integer;
ALTER TABLE public.accreditation_applications
  ADD CONSTRAINT accreditation_applications_student_count_chk CHECK (student_count IS NULL OR student_count >= 0);
COMMENT ON COLUMN public.accreditation_applications.student_count IS 'Students housed, used to calculate facility ratios';

-- Status for ratio / minimum items is always calculated; yes/no items cannot be N/A.
CREATE OR REPLACE FUNCTION public.tg_checklist_item_answer_rules()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r record; _students integer;
BEGIN
  SELECT answer_type, ratio_students_per_unit, min_value INTO _r
    FROM public.accreditation_requirements WHERE id = NEW.requirement_id;
  IF _r.answer_type IS NULL OR _r.answer_type = 'status' THEN RETURN NEW; END IF;

  IF _r.answer_type = 'yes_no' THEN
    IF NEW.status::text = 'not_applicable' THEN
      RAISE EXCEPTION 'Answer Yes or No for this item — it cannot be marked N/A.';
    END IF;
  ELSIF _r.answer_type = 'ratio' THEN
    SELECT student_count INTO _students FROM public.accreditation_applications WHERE id = NEW.application_id;
    IF NEW.provided_value IS NULL THEN
      IF NEW.status::text <> 'not_applicable' THEN NEW.status := 'pending'; END IF;
    ELSIF _students IS NULL OR _students <= 0 THEN
      NEW.status := 'pending';
    ELSIF NEW.provided_value <= 0 THEN
      NEW.status := 'non_compliant';
    ELSIF (_students::numeric / NEW.provided_value) <= _r.ratio_students_per_unit THEN
      NEW.status := 'compliant';
    ELSE
      NEW.status := 'non_compliant';
    END IF;
  ELSIF _r.answer_type = 'minimum' THEN
    IF NEW.provided_value IS NULL THEN
      IF NEW.status::text <> 'not_applicable' THEN NEW.status := 'pending'; END IF;
    ELSIF NEW.provided_value >= _r.min_value THEN
      NEW.status := 'compliant';
    ELSE
      NEW.status := 'non_compliant';
    END IF;
  END IF;

  IF NEW.status::text = 'pending' THEN
    NEW.verified_at := NULL;
  ELSIF NEW.verified_at IS NULL THEN
    NEW.verified_at := now();
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_checklist_item_answer_rules() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS trg_checklist_item_answer_rules ON public.accreditation_checklist_items;
CREATE TRIGGER trg_checklist_item_answer_rules
  BEFORE INSERT OR UPDATE ON public.accreditation_checklist_items
  FOR EACH ROW EXECUTE FUNCTION public.tg_checklist_item_answer_rules();

-- Changing the number of students recalculates every ratio item on that accreditation.
CREATE OR REPLACE FUNCTION public.tg_accred_student_count_recalc()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.student_count IS DISTINCT FROM OLD.student_count THEN
    UPDATE public.accreditation_checklist_items i
       SET provided_value = i.provided_value
      FROM public.accreditation_requirements r
     WHERE r.id = i.requirement_id AND r.answer_type = 'ratio' AND i.application_id = NEW.id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_accred_student_count_recalc() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS trg_accred_student_count_recalc ON public.accreditation_applications;
CREATE TRIGGER trg_accred_student_count_recalc
  AFTER UPDATE OF student_count ON public.accreditation_applications
  FOR EACH ROW EXECUTE FUNCTION public.tg_accred_student_count_recalc();