CREATE POLICY "universities_public_read" ON public.universities FOR SELECT TO anon USING (true);
CREATE POLICY "campuses_public_read" ON public.campuses FOR SELECT TO anon, authenticated USING (true);
GRANT SELECT ON public.universities TO anon;
GRANT SELECT ON public.campuses TO anon;
GRANT SELECT ON public.campuses TO authenticated;
GRANT SELECT ON public.accommodation_universities TO anon;
GRANT SELECT ON public.accommodations TO anon;