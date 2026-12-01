REVOKE EXECUTE ON FUNCTION public.get_maintenance_accommodation_options() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.staff_university_id() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.staff_sees_campus(uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.can_transition_application(uuid, uuid, application_status) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.employer_org_contact(uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.report_suspicious_request(text, text, text, text, text, jsonb) FROM anon;