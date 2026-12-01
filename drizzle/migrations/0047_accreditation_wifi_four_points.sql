ALTER TABLE public.accreditation_requirements DROP CONSTRAINT accreditation_requirements_answer_type_chk;
ALTER TABLE public.accreditation_requirements ADD CONSTRAINT accreditation_requirements_answer_type_chk
  CHECK (answer_type = ANY (ARRAY['status','yes_no','ratio','minimum','wifi_points']));
ALTER TABLE public.accreditation_requirements DROP CONSTRAINT accreditation_requirements_answer_fields_chk;
ALTER TABLE public.accreditation_requirements ADD CONSTRAINT accreditation_requirements_answer_fields_chk CHECK (
  (answer_type <> 'ratio' OR (ratio_students_per_unit IS NOT NULL AND ratio_students_per_unit > 0))
  AND (answer_type NOT IN ('minimum','wifi_points') OR (min_value IS NOT NULL AND min_value > 0))
);

CREATE TABLE public.accreditation_wifi_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.accreditation_applications(id) ON DELETE CASCADE,
  point_no smallint NOT NULL CHECK (point_no BETWEEN 1 AND 4),
  location text NOT NULL CHECK (length(btrim(location)) BETWEEN 1 AND 120),
  download_mbps numeric NOT NULL CHECK (download_mbps >= 0 AND download_mbps < 100000),
  upload_mbps numeric CHECK (upload_mbps IS NULL OR (upload_mbps >= 0 AND upload_mbps < 100000)),
  ping_ms numeric CHECK (ping_ms IS NULL OR (ping_ms >= 0 AND ping_ms < 100000)),
  tested_at timestamptz NOT NULL DEFAULT now(),
  recorded_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (application_id, point_no)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accreditation_wifi_tests TO authenticated;
GRANT ALL ON public.accreditation_wifi_tests TO service_role;
ALTER TABLE public.accreditation_wifi_tests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "wifi tests read" ON public.accreditation_wifi_tests FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.owns_accreditation_application(application_id)
  OR (public.has_role(auth.uid(), 'university_staff'::app_role) AND public.staff_sees_accreditation_application(application_id))
);
CREATE POLICY "wifi tests insert" ON public.accreditation_wifi_tests FOR INSERT TO authenticated WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::app_role)
  OR (public.has_role(auth.uid(), 'university_staff'::app_role) AND public.staff_sees_accreditation_application(application_id))
);
CREATE POLICY "wifi tests update" ON public.accreditation_wifi_tests FOR UPDATE TO authenticated USING (
  public.has_role(auth.uid(), 'super_admin'::app_role)
  OR (public.has_role(auth.uid(), 'university_staff'::app_role) AND public.staff_sees_accreditation_application(application_id))
) WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::app_role)
  OR (public.has_role(auth.uid(), 'university_staff'::app_role) AND public.staff_sees_accreditation_application(application_id))
);
CREATE POLICY "wifi tests delete" ON public.accreditation_wifi_tests FOR DELETE TO authenticated USING (
  public.has_role(auth.uid(), 'super_admin'::app_role)
  OR (public.has_role(auth.uid(), 'university_staff'::app_role) AND public.staff_sees_accreditation_application(application_id))
);

CREATE TRIGGER trg_wifi_tests_updated BEFORE UPDATE ON public.accreditation_wifi_tests
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

CREATE OR REPLACE FUNCTION public.tg_checklist_item_answer_rules()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _r record; _students integer; _points integer; _lowest numeric;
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
  ELSIF _r.answer_type = 'wifi_points' THEN
    SELECT count(*), min(download_mbps) INTO _points, _lowest
      FROM public.accreditation_wifi_tests WHERE application_id = NEW.application_id;
    IF _points = 0 AND NEW.status::text = 'not_applicable' THEN
      NEW.provided_value := NULL;
    ELSE
      NEW.provided_value := _lowest;
      IF _points < 4 THEN NEW.status := 'pending';
      ELSIF _lowest >= _r.min_value THEN NEW.status := 'compliant';
      ELSE NEW.status := 'non_compliant';
      END IF;
    END IF;
  END IF;

  IF NEW.status::text = 'pending' THEN
    NEW.verified_at := NULL;
  ELSIF NEW.verified_at IS NULL THEN
    NEW.verified_at := now();
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.tg_wifi_tests_recalc()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _app uuid := COALESCE(NEW.application_id, OLD.application_id);
BEGIN
  UPDATE public.accreditation_checklist_items i
     SET provided_value = i.provided_value
    FROM public.accreditation_requirements r
   WHERE r.id = i.requirement_id AND r.answer_type = 'wifi_points' AND i.application_id = _app;
  RETURN NULL;
END $function$;

CREATE TRIGGER trg_wifi_tests_recalc AFTER INSERT OR UPDATE OR DELETE ON public.accreditation_wifi_tests
  FOR EACH ROW EXECUTE FUNCTION public.tg_wifi_tests_recalc();