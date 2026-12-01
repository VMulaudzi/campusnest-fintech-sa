-- 1) Column-level privileges: anonymous visitors can only read safe listing columns.
REVOKE SELECT ON public.accommodations FROM anon;
GRANT SELECT (
  id, campus_id, name, address, distance_from_campus_km, total_rooms,
  accreditation_status, accreditation_expires_on,
  has_fire_safety_cert, has_health_safety_cert, has_zoning_cert,
  has_wifi, has_backup_power, has_study_areas, has_security_24_7,
  has_daily_meals, has_transport_service,
  photos, description, created_at, updated_at
) ON public.accommodations TO anon;

-- 2) Lease documents storage: only the owning provider, the student the lease
--    belongs to, or a portfolio admin may read an object.
DROP POLICY IF EXISTS lease_docs_storage_read ON storage.objects;

CREATE POLICY lease_docs_storage_read
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'lease-documents'
  AND (
    public.is_portfolio_admin()
    OR EXISTS (
      SELECT 1
      FROM public.lease_documents ld
      WHERE ld.file_path = storage.objects.name
        AND public.owns_accommodation(ld.accommodation_id)
    )
    OR EXISTS (
      SELECT 1
      FROM public.lease_documents ld
      JOIN public.lease_acceptances la ON la.lease_document_id = ld.id
      WHERE ld.file_path = storage.objects.name
        AND la.student_id = public.current_student_id()
    )
    OR EXISTS (
      SELECT 1
      FROM public.lease_documents ld
      WHERE ld.file_path = storage.objects.name
        AND public.student_in_accommodation(ld.accommodation_id)
    )
  )
);