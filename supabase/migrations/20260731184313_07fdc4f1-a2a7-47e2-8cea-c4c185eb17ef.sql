CREATE POLICY "operators read maintenance request photos"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'maintenance-photos'
  AND EXISTS (
    SELECT 1 FROM public.maintenance_requests r
    WHERE r.id::text = (storage.foldername(name))[1]
      AND (
        public.has_role(auth.uid(), 'super_admin')
        OR public.has_role(auth.uid(), 'campus_admin')
        OR public.has_role(auth.uid(), 'manager')
        OR public.has_role(auth.uid(), 'university_staff')
        OR public.owns_accommodation(r.accommodation_id)
      )
  )
);

CREATE POLICY "operators upload maintenance request photos"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'maintenance-photos'
  AND EXISTS (
    SELECT 1 FROM public.maintenance_requests r
    WHERE r.id::text = (storage.foldername(name))[1]
      AND (
        public.has_role(auth.uid(), 'super_admin')
        OR public.has_role(auth.uid(), 'campus_admin')
        OR public.has_role(auth.uid(), 'manager')
        OR public.has_role(auth.uid(), 'university_staff')
        OR public.owns_accommodation(r.accommodation_id)
      )
  )
);

CREATE POLICY "operators delete maintenance request photos"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'maintenance-photos'
  AND EXISTS (
    SELECT 1 FROM public.maintenance_requests r
    WHERE r.id::text = (storage.foldername(name))[1]
      AND (
        public.has_role(auth.uid(), 'super_admin')
        OR public.has_role(auth.uid(), 'campus_admin')
        OR public.has_role(auth.uid(), 'manager')
        OR public.owns_accommodation(r.accommodation_id)
      )
  )
);