-- The accreditation requirement list is a shared catalogue with no personal data.
-- Every signed-in role that opens an application (providers, university accreditors,
-- campus staff) needs it to see the checklist; writes stay with super admins.
CREATE POLICY "Signed-in users read accreditation requirements"
  ON public.accreditation_requirements
  FOR SELECT
  TO authenticated
  USING (true);