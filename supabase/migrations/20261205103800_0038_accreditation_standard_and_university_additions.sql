ALTER TABLE public.accreditation_requirements
  ADD COLUMN IF NOT EXISTS university_id uuid REFERENCES public.universities(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS standard_code text;
ALTER TABLE public.accreditation_scorecard_criteria
  ADD COLUMN IF NOT EXISTS standard_code text;

COMMENT ON COLUMN public.accreditation_requirements.university_id IS 'NULL = standard checklist for every university; set = that university''s own addition';
COMMENT ON COLUMN public.accreditation_requirements.standard_code IS 'COO / COC / FIRE: locked standard certificate, always mandatory';
COMMENT ON COLUMN public.accreditation_scorecard_criteria.standard_code IS 'COO / COC / FIRE: locked standard certificate, always mandatory';

CREATE INDEX IF NOT EXISTS accreditation_requirements_university_idx ON public.accreditation_requirements(university_id);
CREATE UNIQUE INDEX IF NOT EXISTS accreditation_requirements_standard_code_uq
  ON public.accreditation_requirements(standard_code) WHERE standard_code IS NOT NULL;

-- Backfill: tag the standard certificates already in place
UPDATE public.accreditation_requirements SET standard_code = 'COO'  WHERE code = 'OCC-CERT';
UPDATE public.accreditation_requirements SET standard_code = 'COC'  WHERE code = 'ELEC-COC';
UPDATE public.accreditation_requirements SET standard_code = 'FIRE' WHERE code = 'FIRE-CERT';
UPDATE public.accreditation_scorecard_criteria c SET standard_code = x.std
  FROM (VALUES ('BC2','COO'),('BC3','COC'),('BC4','FIRE'),('BC02','COO'),('BC03','COC'),('BC04','FIRE')) AS x(code, std),
       public.accreditation_scorecard_sections s
 WHERE c.section_id = s.id AND c.code = x.code AND c.is_mandatory
   AND s.scorecard_id IN ('b6e592f1-44ff-4e5b-ac07-7ea727b1d808','a6125658-b783-485c-baf1-06c6fe5322ba');

-- Universities a residence serves (its campus university plus linked universities)
CREATE OR REPLACE FUNCTION public.accommodation_university_ids(_accommodation_id uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(DISTINCT u), '{}') FROM (
    SELECT c.university_id AS u FROM public.accommodations a JOIN public.campuses c ON c.id = a.campus_id
     WHERE a.id = _accommodation_id AND c.university_id IS NOT NULL
    UNION
    SELECT au.university_id FROM public.accommodation_universities au WHERE au.accommodation_id = _accommodation_id
  ) x
$$;
REVOKE ALL ON FUNCTION public.accommodation_university_ids(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.accommodation_university_ids(uuid) TO authenticated, service_role;

-- Seed checklist: standard items + additions of the residence's universities
CREATE OR REPLACE FUNCTION public.tg_seed_checklist_after_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _unis uuid[] := public.accommodation_university_ids(NEW.accommodation_id);
BEGIN
  INSERT INTO public.accreditation_checklist_items (application_id, requirement_id)
  SELECT NEW.id, r.id FROM public.accreditation_requirements r
   WHERE r.active AND (r.university_id IS NULL OR r.university_id = ANY(_unis))
  ON CONFLICT (application_id, requirement_id) DO NOTHING;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS applications_seed_checklist ON public.accreditation_applications;
CREATE TRIGGER applications_seed_checklist AFTER INSERT ON public.accreditation_applications
  FOR EACH ROW EXECUTE FUNCTION public.tg_seed_checklist_after_insert();

-- New / re-activated checklist items reach open accreditations they apply to
CREATE OR REPLACE FUNCTION public.tg_requirement_reach_open_apps()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT NEW.active THEN RETURN NEW; END IF;
  INSERT INTO public.accreditation_checklist_items (application_id, requirement_id)
  SELECT a.id, NEW.id FROM public.accreditation_applications a
   WHERE a.status::text IN ('draft','submitted','under_review','inspection_scheduled')
     AND (NEW.university_id IS NULL OR NEW.university_id = ANY(public.accommodation_university_ids(a.accommodation_id)))
  ON CONFLICT (application_id, requirement_id) DO NOTHING;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_requirement_reach_open_apps ON public.accreditation_requirements;
CREATE TRIGGER trg_requirement_reach_open_apps
  AFTER INSERT OR UPDATE OF active, university_id ON public.accreditation_requirements
  FOR EACH ROW EXECUTE FUNCTION public.tg_requirement_reach_open_apps();

-- Lock standard certificates on the checklist; university staff cannot touch standard items
CREATE OR REPLACE FUNCTION public.tg_guard_requirement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.standard_code IS NOT NULL THEN
      RAISE EXCEPTION 'Standard certificates cannot be removed from the checklist.';
    END IF;
    -- Remove untouched (pending, no evidence) rows so the item can be deleted
    DELETE FROM public.accreditation_checklist_items i
     WHERE i.requirement_id = OLD.id AND i.status::text = 'pending'
       AND NOT EXISTS (SELECT 1 FROM public.accreditation_documents d
                        WHERE d.application_id = i.application_id AND d.requirement_id = OLD.id);
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.standard_code IS NOT NULL THEN
    IF NEW.standard_code IS DISTINCT FROM OLD.standard_code OR NOT NEW.is_mandatory
       OR NOT NEW.active OR NEW.university_id IS NOT NULL THEN
      RAISE EXCEPTION 'Standard certificates stay mandatory and on every checklist.';
    END IF;
  END IF;
  IF TG_OP = 'INSERT' AND NEW.standard_code IS NOT NULL AND NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Only Grow-Link can add standard certificates.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_requirement ON public.accreditation_requirements;
CREATE TRIGGER trg_guard_requirement BEFORE INSERT OR UPDATE OR DELETE ON public.accreditation_requirements
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_requirement();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.accreditation_requirements TO authenticated;
GRANT ALL ON public.accreditation_requirements TO service_role;

DROP POLICY IF EXISTS "university staff add own checklist items" ON public.accreditation_requirements;
CREATE POLICY "university staff add own checklist items" ON public.accreditation_requirements
  FOR INSERT TO authenticated
  WITH CHECK (university_id IS NOT NULL AND standard_code IS NULL AND public.can_manage_university(university_id));
DROP POLICY IF EXISTS "university staff edit own checklist items" ON public.accreditation_requirements;
CREATE POLICY "university staff edit own checklist items" ON public.accreditation_requirements
  FOR UPDATE TO authenticated
  USING (university_id IS NOT NULL AND public.can_manage_university(university_id))
  WITH CHECK (university_id IS NOT NULL AND standard_code IS NULL AND public.can_manage_university(university_id));
DROP POLICY IF EXISTS "university staff remove own checklist items" ON public.accreditation_requirements;
CREATE POLICY "university staff remove own checklist items" ON public.accreditation_requirements
  FOR DELETE TO authenticated
  USING (university_id IS NOT NULL AND public.can_manage_university(university_id));

-- Lock standard certificates on scorecards
CREATE OR REPLACE FUNCTION public.tg_guard_standard_criterion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- Allowed only when the whole section/scorecard is being deleted
    IF OLD.standard_code IS NOT NULL
       AND EXISTS (SELECT 1 FROM public.accreditation_scorecard_sections s WHERE s.id = OLD.section_id) THEN
      RAISE EXCEPTION 'Standard certificates cannot be removed from a scorecard.';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.standard_code IS NOT NULL AND (NEW.standard_code IS DISTINCT FROM OLD.standard_code
       OR NOT NEW.is_mandatory OR NOT NEW.requires_evidence) THEN
    RAISE EXCEPTION 'Standard certificates stay mandatory and need evidence.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_standard_criterion ON public.accreditation_scorecard_criteria;
CREATE TRIGGER trg_guard_standard_criterion BEFORE UPDATE OR DELETE ON public.accreditation_scorecard_criteria
  FOR EACH ROW EXECUTE FUNCTION public.tg_guard_standard_criterion();

-- Make sure a scorecard carries all three standard certificates
CREATE OR REPLACE FUNCTION public.ensure_standard_certificates(_scorecard_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _sec uuid; _std record;
BEGIN
  FOR _std IN SELECT * FROM (VALUES
      ('COO',  'Certificate of Occupancy (COO)', 1),
      ('COC',  'Electrical Certificate of Compliance (CoC)', 2),
      ('FIRE', 'Fire Certificate (SANS)', 3)) AS v(code, title, ord)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.accreditation_scorecard_criteria c
                     JOIN public.accreditation_scorecard_sections s ON s.id = c.section_id
                    WHERE s.scorecard_id = _scorecard_id AND c.standard_code = _std.code) THEN
      IF _sec IS NULL THEN
        SELECT id INTO _sec FROM public.accreditation_scorecard_sections
         WHERE scorecard_id = _scorecard_id AND code = 'STD';
        IF _sec IS NULL THEN
          INSERT INTO public.accreditation_scorecard_sections (scorecard_id, code, name, description, weight, sort_order, is_mandatory)
          VALUES (_scorecard_id, 'STD', 'Standard certificates',
                  'Required for every university: COO, Electrical CoC and Fire Certificate.', 0, 0, true)
          RETURNING id INTO _sec;
        END IF;
      END IF;
      INSERT INTO public.accreditation_scorecard_criteria
        (section_id, code, title, max_score, is_critical, requires_evidence, is_mandatory, standard_code, sort_order)
      VALUES (_sec, 'STD-' || _std.code, _std.title, 10, true, true, true, _std.code, _std.ord)
      ON CONFLICT (section_id, code) DO UPDATE SET standard_code = EXCLUDED.standard_code, is_mandatory = true, requires_evidence = true;
    END IF;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.ensure_standard_certificates(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_standard_certificates(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.tg_scorecard_standard_certificates()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(current_setting('app.copying_scorecard', true), '') <> 'on' THEN
    PERFORM public.ensure_standard_certificates(NEW.id);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_scorecard_standard_certificates ON public.accreditation_scorecards;
CREATE TRIGGER trg_scorecard_standard_certificates AFTER INSERT ON public.accreditation_scorecards
  FOR EACH ROW EXECUTE FUNCTION public.tg_scorecard_standard_certificates();

-- Copy a scorecard (e.g. the standard one) as the starting point for a university's own version
CREATE OR REPLACE FUNCTION public.copy_accreditation_scorecard(_source_id uuid, _name text, _version text, _university_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _new uuid; _sec record; _new_sec uuid;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Only super admins can create scorecards';
  END IF;
  PERFORM set_config('app.copying_scorecard', 'on', true);
  INSERT INTO public.accreditation_scorecards (name, version, description, pass_threshold, conditional_threshold, is_active, university_id)
  SELECT _name, coalesce(nullif(_version, ''), '1.0'), description, pass_threshold, conditional_threshold, false, _university_id
    FROM public.accreditation_scorecards WHERE id = _source_id
  RETURNING id INTO _new;
  IF _new IS NULL THEN RAISE EXCEPTION 'Scorecard to copy not found'; END IF;
  FOR _sec IN SELECT * FROM public.accreditation_scorecard_sections WHERE scorecard_id = _source_id LOOP
    INSERT INTO public.accreditation_scorecard_sections (scorecard_id, code, name, description, weight, sort_order, is_mandatory)
    VALUES (_new, _sec.code, _sec.name, _sec.description, _sec.weight, _sec.sort_order, _sec.is_mandatory)
    RETURNING id INTO _new_sec;
    INSERT INTO public.accreditation_scorecard_criteria
      (section_id, code, title, description, max_score, is_critical, requires_evidence, is_mandatory, standard_code, sort_order)
    SELECT _new_sec, code, title, description, max_score, is_critical, requires_evidence, is_mandatory, standard_code, sort_order
      FROM public.accreditation_scorecard_criteria WHERE section_id = _sec.id;
  END LOOP;
  PERFORM set_config('app.copying_scorecard', 'off', true);
  PERFORM public.ensure_standard_certificates(_new);
  RETURN _new;
END $$;
REVOKE ALL ON FUNCTION public.copy_accreditation_scorecard(uuid, text, text, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.copy_accreditation_scorecard(uuid, text, text, uuid) TO authenticated, service_role;