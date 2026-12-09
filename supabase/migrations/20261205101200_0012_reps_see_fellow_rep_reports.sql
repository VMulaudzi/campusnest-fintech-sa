CREATE POLICY "student reps view fellow reps' reports" ON public.maintenance_requests FOR SELECT TO authenticated
USING (
  public.is_residence_rep(accommodation_id)
  AND reporter_contact IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.residence_reps rr
    WHERE rr.accommodation_id = maintenance_requests.accommodation_id
      AND rr.active
      AND lower(rr.email) = lower(maintenance_requests.reporter_contact)
  )
);