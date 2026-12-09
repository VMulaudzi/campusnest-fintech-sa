CREATE OR REPLACE FUNCTION public.list_university_staff(_university_id uuid)
RETURNS TABLE(user_id uuid, full_name text, email text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.user_id, p.full_name, p.email
    FROM public.staff_university_assignments a
    LEFT JOIN public.profiles p ON p.id = a.user_id
   WHERE a.university_id = _university_id
     AND public.can_manage_university(_university_id)
   ORDER BY p.full_name NULLS LAST
$$;
REVOKE EXECUTE ON FUNCTION public.list_university_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_university_staff(uuid) TO authenticated;