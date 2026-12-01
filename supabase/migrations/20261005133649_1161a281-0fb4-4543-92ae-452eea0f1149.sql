CREATE OR REPLACE FUNCTION public.university_nexus_overview(_university_id uuid)
RETURNS TABLE(
  students_count integer,
  nexus_profiles integer,
  opportunity_apps_total integer,
  opportunity_interested integer,
  opportunity_applied integer,
  opportunity_interview integer,
  opportunity_offer integer,
  gap_requests_total integer,
  gap_pending integer,
  gap_approved integer,
  gap_funded integer,
  academic_goals_active integer,
  active_opportunities integer
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  WITH uni_users AS (
    SELECT DISTINCT u.user_id FROM (
      SELECT s.user_id
        FROM public.students s
        JOIN public.campuses c ON c.id = s.campus_id
       WHERE c.university_id = _university_id AND s.user_id IS NOT NULL
      UNION
      SELECT sp.user_id FROM public.student_profiles sp
       WHERE sp.university_id = _university_id
      UNION
      SELECT sp.user_id FROM public.student_profiles sp
        JOIN public.campuses c ON c.id = sp.campus_id
       WHERE c.university_id = _university_id
    ) u WHERE u.user_id IS NOT NULL
  )
  SELECT
    (SELECT count(*)::int FROM uni_users),
    (SELECT count(*)::int FROM public.student_profiles sp
      WHERE sp.university_id = _university_id
         OR sp.campus_id IN (SELECT id FROM public.campuses WHERE university_id = _university_id)),
    (SELECT count(*)::int FROM public.opportunity_applications oa JOIN uni_users u ON u.user_id = oa.user_id),
    (SELECT count(*)::int FROM public.opportunity_applications oa JOIN uni_users u ON u.user_id = oa.user_id WHERE oa.status = 'interested'),
    (SELECT count(*)::int FROM public.opportunity_applications oa JOIN uni_users u ON u.user_id = oa.user_id WHERE oa.status = 'applied'),
    (SELECT count(*)::int FROM public.opportunity_applications oa JOIN uni_users u ON u.user_id = oa.user_id WHERE oa.status = 'interview'),
    (SELECT count(*)::int FROM public.opportunity_applications oa JOIN uni_users u ON u.user_id = oa.user_id WHERE oa.status = 'offer'),
    (SELECT count(*)::int FROM public.gap_funding_requests g JOIN uni_users u ON u.user_id = g.user_id),
    (SELECT count(*)::int FROM public.gap_funding_requests g JOIN uni_users u ON u.user_id = g.user_id WHERE g.status IN ('submitted','under_review')),
    (SELECT count(*)::int FROM public.gap_funding_requests g JOIN uni_users u ON u.user_id = g.user_id WHERE g.status = 'approved'),
    (SELECT count(*)::int FROM public.gap_funding_requests g JOIN uni_users u ON u.user_id = g.user_id WHERE g.status = 'funded'),
    (SELECT count(*)::int FROM public.academic_goals g JOIN uni_users u ON u.user_id = g.user_id WHERE g.status = 'active'),
    (SELECT count(*)::int FROM public.opportunities o WHERE o.is_active)
  WHERE public.can_manage_university(_university_id);
$function$;

GRANT EXECUTE ON FUNCTION public.university_nexus_overview(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.university_nexus_overview(uuid) TO service_role;