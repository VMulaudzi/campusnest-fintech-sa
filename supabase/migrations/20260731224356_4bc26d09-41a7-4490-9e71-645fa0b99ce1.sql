
ALTER TABLE public.accreditation_documents
  ADD COLUMN IF NOT EXISTS accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE CASCADE;

ALTER TABLE public.accreditation_documents ALTER COLUMN application_id DROP NOT NULL;

ALTER TABLE public.accreditation_documents
  DROP CONSTRAINT IF EXISTS accreditation_documents_parent_chk;
ALTER TABLE public.accreditation_documents
  ADD CONSTRAINT accreditation_documents_parent_chk
  CHECK (application_id IS NOT NULL OR accommodation_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS accreditation_documents_accommodation_idx
  ON public.accreditation_documents (accommodation_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.accreditation_documents TO authenticated;
GRANT ALL ON public.accreditation_documents TO service_role;

DROP POLICY IF EXISTS "Providers manage building accreditation documents" ON public.accreditation_documents;
CREATE POLICY "Providers manage building accreditation documents"
ON public.accreditation_documents
FOR ALL
TO authenticated
USING (accommodation_id IS NOT NULL AND public.owns_accommodation(accommodation_id))
WITH CHECK (accommodation_id IS NOT NULL AND public.owns_accommodation(accommodation_id));

DROP POLICY IF EXISTS "Staff read building accreditation documents" ON public.accreditation_documents;
CREATE POLICY "Staff read building accreditation documents"
ON public.accreditation_documents
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'manager'::app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::app_role)
);

DROP POLICY IF EXISTS acc_docs_read ON storage.objects;
CREATE POLICY acc_docs_read ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'accreditation-documents' AND (
    public.has_role(auth.uid(), 'super_admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.accreditation_applications a
               WHERE a.id::text = (storage.foldername(name))[1] AND a.created_by = auth.uid())
    OR ((storage.foldername(name))[1] = 'building'
        AND public.owns_accommodation(((storage.foldername(name))[2])::uuid))
  )
);

DROP POLICY IF EXISTS acc_docs_insert ON storage.objects;
CREATE POLICY acc_docs_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'accreditation-documents' AND (
    public.has_role(auth.uid(), 'super_admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.accreditation_applications a
               WHERE a.id::text = (storage.foldername(name))[1] AND a.created_by = auth.uid())
    OR ((storage.foldername(name))[1] = 'building'
        AND public.owns_accommodation(((storage.foldername(name))[2])::uuid))
  )
);

DROP POLICY IF EXISTS acc_docs_update ON storage.objects;
CREATE POLICY acc_docs_update ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'accreditation-documents' AND (
    public.has_role(auth.uid(), 'super_admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.accreditation_applications a
               WHERE a.id::text = (storage.foldername(name))[1] AND a.created_by = auth.uid())
    OR ((storage.foldername(name))[1] = 'building'
        AND public.owns_accommodation(((storage.foldername(name))[2])::uuid))
  )
)
WITH CHECK (
  bucket_id = 'accreditation-documents' AND (
    public.has_role(auth.uid(), 'super_admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.accreditation_applications a
               WHERE a.id::text = (storage.foldername(name))[1] AND a.created_by = auth.uid())
    OR ((storage.foldername(name))[1] = 'building'
        AND public.owns_accommodation(((storage.foldername(name))[2])::uuid))
  )
);

DROP POLICY IF EXISTS acc_docs_delete ON storage.objects;
CREATE POLICY acc_docs_delete ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'accreditation-documents' AND (
    public.has_role(auth.uid(), 'super_admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.accreditation_applications a
               WHERE a.id::text = (storage.foldername(name))[1] AND a.created_by = auth.uid())
    OR ((storage.foldername(name))[1] = 'building'
        AND public.owns_accommodation(((storage.foldername(name))[2])::uuid))
  )
);
