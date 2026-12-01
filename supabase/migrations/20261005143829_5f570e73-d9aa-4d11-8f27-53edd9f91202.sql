CREATE TABLE public.funded_list_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid REFERENCES public.universities(id) ON DELETE CASCADE,
  funder_id uuid REFERENCES public.funders(id) ON DELETE CASCADE,
  academic_year int NOT NULL DEFAULT extract(year from now())::int,
  student_number text NOT NULL,
  full_name text,
  id_number text,
  funding_categories text[] NOT NULL DEFAULT '{}',
  amount numeric,
  uploaded_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT funded_list_owner CHECK (university_id IS NOT NULL OR funder_id IS NOT NULL)
);
CREATE UNIQUE INDEX funded_list_unique ON public.funded_list_entries (coalesce(university_id,'00000000-0000-0000-0000-000000000000'::uuid), coalesce(funder_id,'00000000-0000-0000-0000-000000000000'::uuid), academic_year, upper(trim(student_number)));
CREATE INDEX funded_list_sn ON public.funded_list_entries (upper(trim(student_number)), academic_year);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.funded_list_entries TO authenticated;
GRANT ALL ON public.funded_list_entries TO service_role;
ALTER TABLE public.funded_list_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "funded list owners manage" ON public.funded_list_entries FOR ALL TO authenticated
USING (public.is_portfolio_admin() OR (university_id IS NOT NULL AND public.can_manage_university(university_id)) OR (funder_id IS NOT NULL AND public.owns_funder(funder_id)))
WITH CHECK (public.is_portfolio_admin() OR (university_id IS NOT NULL AND public.can_manage_university(university_id)) OR (funder_id IS NOT NULL AND public.owns_funder(funder_id)));

CREATE TABLE public.provider_applicant_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  academic_year int NOT NULL DEFAULT extract(year from now())::int,
  student_number text NOT NULL,
  full_name text,
  email text,
  source text NOT NULL DEFAULT 'upload',
  application_id uuid REFERENCES public.applications(id) ON DELETE SET NULL,
  decision text NOT NULL DEFAULT 'pending',
  decision_notes text,
  decided_by uuid,
  decided_at timestamptz,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT par_source CHECK (source IN ('upload','application')),
  CONSTRAINT par_decision CHECK (decision IN ('pending','accepted','rejected'))
);
CREATE UNIQUE INDEX par_unique ON public.provider_applicant_reviews (accommodation_id, academic_year, upper(trim(student_number)));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_applicant_reviews TO authenticated;
GRANT ALL ON public.provider_applicant_reviews TO service_role;
ALTER TABLE public.provider_applicant_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "residence team manage applicant reviews" ON public.provider_applicant_reviews FOR ALL TO authenticated
USING (public.is_portfolio_admin() OR public.can_view_building(accommodation_id))
WITH CHECK (public.is_portfolio_admin() OR public.can_view_building(accommodation_id));

CREATE OR REPLACE FUNCTION public.funded_match_for_building(_accommodation_id uuid, _year int)
RETURNS TABLE (review_id uuid, student_number text, full_name text, source text, decision text, decision_notes text, decided_at timestamptz, funded boolean, funded_by text, funding_categories text[], funded_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.is_portfolio_admin() OR public.can_view_building(_accommodation_id)) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  RETURN QUERY
  SELECT r.id, r.student_number, r.full_name, r.source, r.decision, r.decision_notes, r.decided_at,
    (count(f.id) > 0),
    string_agg(DISTINCT coalesce(fu.name, u.name), ', '),
    coalesce(array(SELECT DISTINCT unnest(array_agg(c)) ), '{}')::text[],
    max(f.full_name)
  FROM public.provider_applicant_reviews r
  LEFT JOIN public.funded_list_entries f ON upper(trim(f.student_number)) = upper(trim(r.student_number)) AND f.academic_year = r.academic_year
  LEFT JOIN public.funders fu ON fu.id = f.funder_id
  LEFT JOIN public.universities u ON u.id = f.university_id
  LEFT JOIN LATERAL unnest(coalesce(f.funding_categories,'{}')) c ON true
  WHERE r.accommodation_id = _accommodation_id AND r.academic_year = _year
  GROUP BY r.id
  ORDER BY (count(f.id) > 0), r.student_number;
END $$;
REVOKE EXECUTE ON FUNCTION public.funded_match_for_building(uuid,int) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.funded_match_for_building(uuid,int) TO authenticated;

CREATE OR REPLACE FUNCTION public.import_building_applications(_accommodation_id uuid, _year int)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT (public.is_portfolio_admin() OR public.can_view_building(_accommodation_id)) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  INSERT INTO public.provider_applicant_reviews (accommodation_id, academic_year, student_number, full_name, email, source, application_id)
  SELECT DISTINCT ON (upper(trim(s.student_number))) _accommodation_id, _year, trim(s.student_number), trim(concat_ws(' ', s.first_name, s.last_name)), s.email, 'application', a.id
  FROM public.applications a JOIN public.students s ON s.id = a.student_id
  WHERE (a.accommodation_id = _accommodation_id OR a.preferred_accommodation_id = _accommodation_id)
    AND coalesce(trim(s.student_number),'') <> ''
    AND a.status NOT IN ('withdrawn')
  ORDER BY upper(trim(s.student_number)), a.created_at DESC
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.import_building_applications(uuid,int) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.import_building_applications(uuid,int) TO authenticated;