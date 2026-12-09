COMMENT ON COLUMN public.accreditation_requirements.standard_code IS 'PLANS / ZONING / COO / COC / FIRE / STRUCT / ROOF: locked standard certificate, always mandatory';
COMMENT ON COLUMN public.accreditation_scorecard_criteria.standard_code IS 'PLANS / ZONING / COO / COC / FIRE / STRUCT / ROOF: locked standard certificate, always mandatory';

CREATE OR REPLACE FUNCTION public.ensure_standard_certificates(_scorecard_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _sec uuid; _std record;
BEGIN
  FOR _std IN SELECT * FROM (VALUES
      ('PLANS',  'Approved Building Plans', 'Plans approved by the local municipality.', 1),
      ('ZONING', 'Zoning Certificate', 'Municipal zoning or special consent for student housing.', 2),
      ('COO',    'Certificate of Occupancy (COO)', NULL, 3),
      ('COC',    'Electrical Certificate of Compliance (CoC)', NULL, 4),
      ('FIRE',   'Fire Certificate (SANS)', NULL, 5),
      ('STRUCT', 'Structural Integrity Certificate (Professional Engineer)', 'Structural integrity: signed by a registered Professional Engineer.', 6),
      ('ROOF',   'Roof Loading Certificate (Professional Engineer)', 'Structural integrity: signed by a registered Professional Engineer.', 7)
    ) AS v(code, title, descr, ord)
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
                  'Required for every university: approved building plans, zoning, COO, electrical CoC, fire, structural integrity and roof loading certificates.', 0, 0, true)
          RETURNING id INTO _sec;
        END IF;
      END IF;
      INSERT INTO public.accreditation_scorecard_criteria
        (section_id, code, title, description, max_score, is_critical, requires_evidence, is_mandatory, standard_code, sort_order)
      VALUES (_sec, 'STD-' || _std.code, _std.title, _std.descr, 10, true, true, true, _std.code, _std.ord)
      ON CONFLICT (section_id, code) DO UPDATE SET standard_code = EXCLUDED.standard_code, is_mandatory = true, requires_evidence = true;
    END IF;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.ensure_standard_certificates(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_standard_certificates(uuid) TO service_role;