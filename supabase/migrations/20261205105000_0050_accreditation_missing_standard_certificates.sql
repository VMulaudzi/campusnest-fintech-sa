-- A standard certificate missing from an application's checklist counts as missing, not as "nothing to check".
CREATE OR REPLACE FUNCTION public.accreditation_missing_mandatory(_application_id uuid)
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(t ORDER BY t), '{}') FROM (
    SELECT r.title AS t
      FROM public.accreditation_checklist_items i
      JOIN public.accreditation_requirements r ON r.id = i.requirement_id AND r.is_mandatory
     WHERE i.application_id = _application_id
       AND (i.status::text <> 'compliant'
            OR NOT EXISTS (SELECT 1 FROM public.accreditation_documents d
                            WHERE d.application_id = i.application_id AND d.requirement_id = i.requirement_id))
    UNION
    SELECT r.title
      FROM public.accreditation_requirements r
     WHERE r.active AND r.university_id IS NULL AND r.standard_code IS NOT NULL
       AND EXISTS (SELECT 1 FROM public.accreditation_applications a WHERE a.id = _application_id)
       AND NOT EXISTS (SELECT 1 FROM public.accreditation_checklist_items i
                        WHERE i.application_id = _application_id AND i.requirement_id = r.id)
  ) x
$$;
REVOKE ALL ON FUNCTION public.accreditation_missing_mandatory(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.accreditation_missing_mandatory(uuid) TO authenticated, service_role;

-- Backfill: every application carries every active standard certificate (added as Pending; the score card recalculates).
INSERT INTO public.accreditation_checklist_items (application_id, requirement_id)
SELECT a.id, r.id
  FROM public.accreditation_applications a
  CROSS JOIN public.accreditation_requirements r
 WHERE r.active AND r.university_id IS NULL AND r.standard_code IS NOT NULL
ON CONFLICT (application_id, requirement_id) DO NOTHING;