DROP POLICY IF EXISTS "operators read maintenance request photos" ON storage.objects;
CREATE POLICY "operators read maintenance request photos"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'maintenance-photos'
  AND EXISTS (
    SELECT 1 FROM public.maintenance_requests r
    WHERE r.id::text = (storage.foldername(objects.name))[1]
      AND (
        public.has_role(auth.uid(), 'super_admin'::public.app_role)
        OR public.has_role(auth.uid(), 'manager'::public.app_role)
        OR public.staff_sees_accommodation(r.accommodation_id)
        OR public.owns_accommodation(r.accommodation_id)
      )
  )
);

DROP POLICY IF EXISTS "operators delete maintenance request photos" ON storage.objects;
CREATE POLICY "operators delete maintenance request photos"
ON storage.objects FOR DELETE
USING (
  bucket_id = 'maintenance-photos'
  AND EXISTS (
    SELECT 1 FROM public.maintenance_requests r
    WHERE r.id::text = (storage.foldername(objects.name))[1]
      AND (
        public.has_role(auth.uid(), 'super_admin'::public.app_role)
        OR public.has_role(auth.uid(), 'manager'::public.app_role)
        OR public.staff_sees_accommodation(r.accommodation_id)
        OR public.owns_accommodation(r.accommodation_id)
      )
  )
);