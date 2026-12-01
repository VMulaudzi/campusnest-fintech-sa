CREATE POLICY "opps_read_active_anon"
ON public.opportunities
FOR SELECT
TO anon
USING (is_active);