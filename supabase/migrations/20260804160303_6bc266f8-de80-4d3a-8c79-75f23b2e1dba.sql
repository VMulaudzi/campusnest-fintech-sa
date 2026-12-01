CREATE OR REPLACE FUNCTION public.accommodation_is_accredited(_accommodation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.accommodations acc
    WHERE acc.id = _accommodation_id
      AND acc.accreditation_status = 'accredited'::accreditation_status
  )
$$;

REVOKE ALL ON FUNCTION public.accommodation_is_accredited(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accommodation_is_accredited(uuid) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "acc_unis_public_read_accredited" ON public.accommodation_universities;
CREATE POLICY "acc_unis_public_read_accredited"
ON public.accommodation_universities FOR SELECT TO anon, authenticated
USING (public.accommodation_is_accredited(accommodation_id));