
CREATE OR REPLACE FUNCTION public.university_accommodation_overview(_university_id uuid)
RETURNS TABLE(accommodation_id uuid, name text, address text, campus_name text, photos text[], description text,
  accreditation_status text, beds int, occupied int, vacant int, open_issues int, issues_this_week int, overdue_30 int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH accs AS (
    SELECT a.id FROM public.accommodations a JOIN public.campuses c ON c.id = a.campus_id WHERE c.university_id = _university_id
    UNION
    SELECT au.accommodation_id FROM public.accommodation_universities au WHERE au.university_id = _university_id
  )
  SELECT a.id, a.name, a.address, c.name, COALESCE(a.photos, '{}')::text[], a.description, a.accreditation_status::text,
    COALESCE((SELECT sum(r.capacity)::int FROM public.rooms r WHERE r.accommodation_id = a.id), 0),
    (SELECT count(*)::int FROM public.allocations al JOIN public.rooms r ON r.id = al.room_id WHERE r.accommodation_id = a.id AND al.status = 'active'),
    GREATEST(COALESCE((SELECT sum(r.capacity)::int FROM public.rooms r WHERE r.accommodation_id = a.id), 0)
      - (SELECT count(*)::int FROM public.allocations al JOIN public.rooms r ON r.id = al.room_id WHERE r.accommodation_id = a.id AND al.status = 'active'), 0),
    (SELECT count(*)::int FROM public.maintenance_requests m WHERE m.accommodation_id = a.id AND m.status IN ('open','assigned','in_progress','awaiting_parts')),
    (SELECT count(*)::int FROM public.maintenance_requests m WHERE m.accommodation_id = a.id AND m.created_at >= now() - interval '7 days'),
    (SELECT count(*)::int FROM public.maintenance_requests m WHERE m.accommodation_id = a.id AND m.status IN ('open','assigned','in_progress','awaiting_parts') AND m.created_at < now() - interval '30 days')
  FROM public.accommodations a JOIN accs ON accs.id = a.id LEFT JOIN public.campuses c ON c.id = a.campus_id
  WHERE public.can_manage_university(_university_id)
  ORDER BY a.name;
$$;

CREATE OR REPLACE FUNCTION public.university_opportunity_applications(_university_id uuid)
RETURNS TABLE(id uuid, student_name text, opportunity_title text, opportunity_type text, provider_org text, closes_at date, status text, applied_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH uni_users AS (
    SELECT s.user_id FROM public.students s JOIN public.campuses c ON c.id = s.campus_id WHERE c.university_id = _university_id AND s.user_id IS NOT NULL
    UNION SELECT sp.user_id FROM public.student_profiles sp WHERE sp.university_id = _university_id AND sp.user_id IS NOT NULL
  )
  SELECT oa.id, COALESCE(p.full_name, 'Student'), o.title, o.type::text, o.provider_org, o.closes_at, oa.status::text, COALESCE(oa.applied_at, oa.created_at)
  FROM public.opportunity_applications oa JOIN uni_users u ON u.user_id = oa.user_id
  JOIN public.opportunities o ON o.id = oa.opportunity_id LEFT JOIN public.profiles p ON p.id = oa.user_id
  WHERE public.can_manage_university(_university_id)
  ORDER BY oa.created_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.university_lease_acceptances(_university_id uuid)
RETURNS TABLE(id uuid, residence text, document_title text, doc_type text, version text, signature_name text, accepted_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT la.id, a.name, ld.title, ld.doc_type, ld.version, la.signature_name, la.accepted_at
  FROM public.lease_acceptances la JOIN public.lease_documents ld ON ld.id = la.lease_document_id
  JOIN public.accommodations a ON a.id = ld.accommodation_id
  WHERE public.can_manage_university(_university_id)
    AND (EXISTS (SELECT 1 FROM public.campuses c WHERE c.id = a.campus_id AND c.university_id = _university_id)
      OR EXISTS (SELECT 1 FROM public.accommodation_universities au WHERE au.accommodation_id = a.id AND au.university_id = _university_id))
  ORDER BY la.accepted_at DESC;
$$;

REVOKE ALL ON FUNCTION public.university_accommodation_overview(uuid), public.university_opportunity_applications(uuid), public.university_lease_acceptances(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.university_accommodation_overview(uuid), public.university_opportunity_applications(uuid), public.university_lease_acceptances(uuid) TO authenticated, service_role;

CREATE TABLE public.university_agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  funder_id uuid REFERENCES public.funders(id) ON DELETE SET NULL,
  agreement_type text NOT NULL DEFAULT 'university_provider',
  title text NOT NULL,
  file_path text NOT NULL,
  file_name text,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.university_agreements TO authenticated;
GRANT ALL ON public.university_agreements TO service_role;
ALTER TABLE public.university_agreements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "University staff manage own agreements" ON public.university_agreements FOR ALL TO authenticated
  USING (public.can_manage_university(university_id)) WITH CHECK (public.can_manage_university(university_id));
CREATE POLICY "Providers read agreements for their residences" ON public.university_agreements FOR SELECT TO authenticated
  USING (accommodation_id IS NOT NULL AND public.owns_accommodation(accommodation_id));
CREATE TRIGGER trg_university_agreements_updated BEFORE UPDATE ON public.university_agreements
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
