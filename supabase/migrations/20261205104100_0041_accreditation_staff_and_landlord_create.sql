-- Record who started each application (used by evidence file access).
ALTER TABLE public.accreditation_applications ALTER COLUMN created_by SET DEFAULT auth.uid();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.accreditation_applications TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accreditation_documents TO authenticated;
GRANT SELECT, UPDATE ON public.accreditation_scores TO authenticated;

-- University staff start a draft accreditation for a residence that serves their university.
DROP POLICY IF EXISTS "university staff start linked accreditation applications" ON public.accreditation_applications;
CREATE POLICY "university staff start linked accreditation applications"
ON public.accreditation_applications FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'university_staff'::app_role)
  AND public.staff_sees_accommodation(accommodation_id)
  AND status = 'draft'
  AND decision_at IS NULL AND valid_from IS NULL AND valid_until IS NULL
  AND pass_status IS NULL AND total_score IS NULL AND star_rating IS NULL
  AND supervisor_decision IS NULL
);

-- Landlords apply for their own residence: draft only, no decision, result or reference.
DROP POLICY IF EXISTS "owner starts own accreditation application" ON public.accreditation_applications;
CREATE POLICY "owner starts own accreditation application"
ON public.accreditation_applications FOR INSERT TO authenticated
WITH CHECK (
  public.owns_accommodation(accommodation_id)
  AND status = 'draft'
  AND reference IS NULL
  AND decision_at IS NULL AND valid_from IS NULL AND valid_until IS NULL
  AND pass_status IS NULL AND total_score IS NULL AND star_rating IS NULL
  AND supervisor_decision IS NULL
  AND payment_status = 'unpaid' AND paid_at IS NULL
);

-- University staff score accreditations of residences that serve their university.
DROP POLICY IF EXISTS "uni staff score linked accreditations" ON public.accreditation_scores;
CREATE POLICY "uni staff score linked accreditations"
ON public.accreditation_scores FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'university_staff'::app_role) AND public.staff_sees_accreditation_application(application_id))
WITH CHECK (public.has_role(auth.uid(), 'university_staff'::app_role) AND public.staff_sees_accreditation_application(application_id));

-- University staff attach and remove evidence on linked accreditations.
DROP POLICY IF EXISTS "uni staff add evidence to linked accreditations" ON public.accreditation_documents;
CREATE POLICY "uni staff add evidence to linked accreditations"
ON public.accreditation_documents FOR INSERT TO authenticated
WITH CHECK (
  application_id IS NOT NULL
  AND public.has_role(auth.uid(), 'university_staff'::app_role)
  AND public.staff_sees_accreditation_application(application_id)
);
DROP POLICY IF EXISTS "uni staff remove evidence on linked accreditations" ON public.accreditation_documents;
CREATE POLICY "uni staff remove evidence on linked accreditations"
ON public.accreditation_documents FOR DELETE TO authenticated
USING (
  application_id IS NOT NULL
  AND public.has_role(auth.uid(), 'university_staff'::app_role)
  AND public.staff_sees_accreditation_application(application_id)
);

-- Landlords attach evidence to their own application while it is still open, and remove their own uploads.
CREATE OR REPLACE FUNCTION public.owns_open_accreditation_application(_app_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.accreditation_applications a
    WHERE a.id = _app_id
      AND a.status IN ('draft','submitted','under_review','inspection_scheduled')
      AND public.owns_accommodation(a.accommodation_id)
  )
$$;

DROP POLICY IF EXISTS "owner adds evidence to own open application" ON public.accreditation_documents;
CREATE POLICY "owner adds evidence to own open application"
ON public.accreditation_documents FOR INSERT TO authenticated
WITH CHECK (application_id IS NOT NULL AND public.owns_open_accreditation_application(application_id));
DROP POLICY IF EXISTS "owner removes own evidence on open application" ON public.accreditation_documents;
CREATE POLICY "owner removes own evidence on open application"
ON public.accreditation_documents FOR DELETE TO authenticated
USING (application_id IS NOT NULL AND uploaded_by = auth.uid() AND public.owns_open_accreditation_application(application_id));

-- Evidence files (stored under <application id>/...).
DROP POLICY IF EXISTS "uni staff upload accreditation files" ON storage.objects;
CREATE POLICY "uni staff upload accreditation files"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'accreditation-documents'
  AND public.has_role(auth.uid(), 'university_staff'::app_role)
  AND EXISTS (SELECT 1 FROM public.accreditation_applications a
              WHERE a.id::text = (storage.foldername(name))[1]
                AND public.staff_sees_accommodation(a.accommodation_id))
);
DROP POLICY IF EXISTS "uni staff remove accreditation files" ON storage.objects;
CREATE POLICY "uni staff remove accreditation files"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'accreditation-documents'
  AND public.has_role(auth.uid(), 'university_staff'::app_role)
  AND EXISTS (SELECT 1 FROM public.accreditation_applications a
              WHERE a.id::text = (storage.foldername(name))[1]
                AND public.staff_sees_accommodation(a.accommodation_id))
);
DROP POLICY IF EXISTS "owner reads own application files" ON storage.objects;
CREATE POLICY "owner reads own application files"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'accreditation-documents'
  AND EXISTS (SELECT 1 FROM public.accreditation_applications a
              WHERE a.id::text = (storage.foldername(name))[1]
                AND public.owns_accommodation(a.accommodation_id))
);
DROP POLICY IF EXISTS "owner uploads files to own open application" ON storage.objects;
CREATE POLICY "owner uploads files to own open application"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'accreditation-documents'
  AND EXISTS (SELECT 1 FROM public.accreditation_applications a
              WHERE a.id::text = (storage.foldername(name))[1]
                AND public.owns_open_accreditation_application(a.id))
);
DROP POLICY IF EXISTS "owner removes own files on open application" ON storage.objects;
CREATE POLICY "owner removes own files on open application"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'accreditation-documents'
  AND owner = auth.uid()
  AND EXISTS (SELECT 1 FROM public.accreditation_applications a
              WHERE a.id::text = (storage.foldername(name))[1]
                AND public.owns_open_accreditation_application(a.id))
);