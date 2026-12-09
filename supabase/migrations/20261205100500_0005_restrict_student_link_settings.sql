DROP POLICY IF EXISTS "Signed-in users read link setting" ON public.student_link_settings;
CREATE POLICY "Admins read link setting" ON public.student_link_settings FOR SELECT TO authenticated USING (public.is_portfolio_admin());
CREATE OR REPLACE FUNCTION public.student_self_link_enabled()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT self_link_enabled FROM public.student_link_settings WHERE id), false)
$$;
REVOKE ALL ON FUNCTION public.student_self_link_enabled() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_self_link_enabled() TO authenticated;