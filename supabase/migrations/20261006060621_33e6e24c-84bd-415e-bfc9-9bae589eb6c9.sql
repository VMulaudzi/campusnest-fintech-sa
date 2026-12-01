CREATE OR REPLACE FUNCTION public.gap_request_university(_req_student uuid, _req_user uuid, _req_acc uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.university_id FROM public.students s JOIN public.campuses c ON c.id = s.campus_id
   WHERE s.id = _req_student
  UNION
  SELECT c.university_id FROM public.students s JOIN public.campuses c ON c.id = s.campus_id
   JOIN auth.users u ON lower(u.email) = lower(s.email) WHERE u.id = _req_user
  UNION
  SELECT au.university_id FROM public.accommodation_universities au WHERE au.accommodation_id = _req_acc
$$;
REVOKE ALL ON FUNCTION public.gap_request_university(uuid,uuid,uuid) FROM public, anon;

CREATE OR REPLACE FUNCTION public.university_funding_overview(_university_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
  IF NOT (public.is_portfolio_admin() OR public.staff_scope_university(_university_id)) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  SELECT jsonb_build_object(
    'by_year', coalesce((SELECT jsonb_agg(x ORDER BY x->>'academic_year' DESC) FROM (
       SELECT jsonb_build_object('academic_year', academic_year, 'students', count(DISTINCT student_number),
         'amount', coalesce(sum(amount),0), 'from_university', count(*) FILTER (WHERE university_id IS NOT NULL),
         'from_funders', count(*) FILTER (WHERE funder_id IS NOT NULL)) x
       FROM public.funded_list_entries WHERE university_id = _university_id
       GROUP BY academic_year) t), '[]'::jsonb),
    'gap', (SELECT jsonb_build_object(
        'pending', count(*) FILTER (WHERE g.status IN ('submitted','under_review')),
        'approved', count(*) FILTER (WHERE g.status IN ('approved','funded')),
        'rejected', count(*) FILTER (WHERE g.status = 'rejected'),
        'requested', coalesce(sum(g.total_requested) FILTER (WHERE g.status IN ('submitted','under_review')),0),
        'approved_amount', coalesce(sum(g.total_requested) FILTER (WHERE g.status IN ('approved','funded')),0))
      FROM public.gap_funding_requests g
      WHERE _university_id IN (SELECT public.gap_request_university(g.student_id, g.user_id, g.accommodation_id)))
  ) INTO r;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public.university_gap_requests(_university_id uuid)
RETURNS TABLE(id uuid, student_name text, residence text, nsfas_award numeric, landlord_rate numeric,
  monthly_shortfall numeric, months_needed int, total_requested numeric, reason text, status text,
  reviewer_notes text, reviewed_at timestamptz, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.is_portfolio_admin() OR public.staff_scope_university(_university_id)) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  RETURN QUERY
  SELECT g.id, coalesce(nullif(trim(coalesce(s.first_name,'')||' '||coalesce(s.last_name,'')),''), p.full_name, 'Student'),
    a.name, g.nsfas_award::numeric, g.landlord_rate::numeric, g.monthly_shortfall::numeric, g.months_needed::int,
    g.total_requested::numeric, g.reason, g.status::text, g.reviewer_notes, g.reviewed_at, g.created_at
  FROM public.gap_funding_requests g
  LEFT JOIN public.students s ON s.id = g.student_id
  LEFT JOIN public.profiles p ON p.id = g.user_id
  LEFT JOIN public.accommodations a ON a.id = g.accommodation_id
  WHERE g.status <> 'draft'
    AND _university_id IN (SELECT public.gap_request_university(g.student_id, g.user_id, g.accommodation_id))
  ORDER BY g.created_at DESC;
END $$;

CREATE OR REPLACE FUNCTION public.university_decide_gap_request(_id uuid, _status text, _notes text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g public.gap_funding_requests;
BEGIN
  IF _status NOT IN ('under_review','approved','rejected') THEN RAISE EXCEPTION 'Invalid decision'; END IF;
  SELECT * INTO g FROM public.gap_funding_requests WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found'; END IF;
  IF NOT (public.is_portfolio_admin() OR EXISTS (
      SELECT 1 FROM public.gap_request_university(g.student_id, g.user_id, g.accommodation_id) u(uid)
      WHERE public.staff_scope_university(u.uid))) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  IF NOT (public.is_portfolio_admin() OR public.has_role(auth.uid(),'university_staff') OR public.has_role(auth.uid(),'university_approver')) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  IF g.status NOT IN ('submitted','under_review') THEN RAISE EXCEPTION 'This request has already been decided'; END IF;
  UPDATE public.gap_funding_requests SET status = _status::gap_funding_status, reviewed_by = auth.uid(),
    reviewed_at = now(), reviewer_notes = nullif(_notes,''), updated_at = now() WHERE id = _id;
END $$;

REVOKE ALL ON FUNCTION public.university_funding_overview(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.university_gap_requests(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.university_decide_gap_request(uuid,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.university_funding_overview(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.university_gap_requests(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.university_decide_gap_request(uuid,text,text) TO authenticated;