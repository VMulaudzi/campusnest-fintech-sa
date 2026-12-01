-- 1) Scope manager updates on accommodations to buildings they actually administer.
DROP POLICY IF EXISTS "managers update accommodations" ON public.accommodations;

CREATE POLICY "managers update scoped accommodations"
ON public.accommodations
FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'manager'::app_role)
  AND (
    owner_user_id = auth.uid()
    OR public.staff_sees_accommodation(id)
    OR public.can_view_building(id)
  )
)
WITH CHECK (
  public.has_role(auth.uid(), 'manager'::app_role)
  AND (
    owner_user_id = auth.uid()
    OR public.staff_sees_accommodation(id)
    OR public.can_view_building(id)
  )
);

-- 2) Validate anonymous provider application submissions (mirrors contact_requests).
DROP POLICY IF EXISTS "provider_apps_insert_anon" ON public.provider_applications;

CREATE POLICY "provider_apps_insert_anon"
ON public.provider_applications
FOR INSERT
TO anon
WITH CHECK (
  user_id IS NULL
  AND char_length(company_name) BETWEEN 1 AND 200
  AND char_length(property_name) BETWEEN 1 AND 200
  AND (contact_person IS NULL OR char_length(contact_person) <= 200)
  AND contact_email IS NOT NULL
  AND contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  AND char_length(contact_email) <= 320
  AND (
    contact_phone IS NULL
    OR (char_length(contact_phone) BETWEEN 6 AND 20 AND contact_phone ~ '^[0-9+()\s-]+$')
  )
  AND (city IS NULL OR char_length(city) <= 120)
  AND (province IS NULL OR char_length(province) <= 120)
  AND (reviewer_notes IS NULL OR char_length(reviewer_notes) <= 2000)
);