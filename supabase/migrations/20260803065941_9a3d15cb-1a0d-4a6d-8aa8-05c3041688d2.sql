-- Providers may create residences, always owned by themselves and never self-accredited.
CREATE POLICY "provider creates own accommodation"
ON public.accommodations
FOR INSERT
TO authenticated
WITH CHECK (
  has_role(auth.uid(), 'accommodation_provider'::app_role)
  AND owner_user_id = auth.uid()
  AND accreditation_status = 'draft'::accreditation_status
);

-- Providers may remove residences they own while still in draft.
CREATE POLICY "provider deletes own draft accommodation"
ON public.accommodations
FOR DELETE
TO authenticated
USING (
  has_role(auth.uid(), 'accommodation_provider'::app_role)
  AND owner_user_id = auth.uid()
  AND accreditation_status = 'draft'::accreditation_status
);