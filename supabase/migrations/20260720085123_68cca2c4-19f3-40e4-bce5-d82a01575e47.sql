-- 1) accreditation_scores: restrict writes to super_admin (reads unchanged)
DROP POLICY IF EXISTS "auth_all_accreditation_scores" ON public.accreditation_scores;
DROP POLICY IF EXISTS "authenticated_all_accreditation_scores" ON public.accreditation_scores;
DROP POLICY IF EXISTS "accreditation_scores_all" ON public.accreditation_scores;
DROP POLICY IF EXISTS "accreditation_scores_write" ON public.accreditation_scores;
DROP POLICY IF EXISTS "accreditation_scores_read" ON public.accreditation_scores;

CREATE POLICY "accreditation_scores_read"
  ON public.accreditation_scores FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "accreditation_scores_admin_write"
  ON public.accreditation_scores FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "accreditation_scores_admin_update"
  ON public.accreditation_scores FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "accreditation_scores_admin_delete"
  ON public.accreditation_scores FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

-- 2) storage.objects for accreditation-documents: super_admin OR application creator
DROP POLICY IF EXISTS acc_docs_read   ON storage.objects;
DROP POLICY IF EXISTS acc_docs_insert ON storage.objects;
DROP POLICY IF EXISTS acc_docs_update ON storage.objects;
DROP POLICY IF EXISTS acc_docs_delete ON storage.objects;

-- Storage paths in this project are laid out as: <application_id>/<file>
-- So the first path segment is the accreditation_applications.id.
CREATE POLICY acc_docs_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'accreditation-documents'
    AND (
      public.has_role(auth.uid(), 'super_admin')
      OR EXISTS (
        SELECT 1 FROM public.accreditation_applications a
        WHERE a.id::text = (storage.foldername(name))[1]
          AND a.created_by = auth.uid()
      )
    )
  );

CREATE POLICY acc_docs_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'accreditation-documents'
    AND (
      public.has_role(auth.uid(), 'super_admin')
      OR EXISTS (
        SELECT 1 FROM public.accreditation_applications a
        WHERE a.id::text = (storage.foldername(name))[1]
          AND a.created_by = auth.uid()
      )
    )
  );

CREATE POLICY acc_docs_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'accreditation-documents'
    AND (
      public.has_role(auth.uid(), 'super_admin')
      OR EXISTS (
        SELECT 1 FROM public.accreditation_applications a
        WHERE a.id::text = (storage.foldername(name))[1]
          AND a.created_by = auth.uid()
      )
    )
  )
  WITH CHECK (
    bucket_id = 'accreditation-documents'
    AND (
      public.has_role(auth.uid(), 'super_admin')
      OR EXISTS (
        SELECT 1 FROM public.accreditation_applications a
        WHERE a.id::text = (storage.foldername(name))[1]
          AND a.created_by = auth.uid()
      )
    )
  );

CREATE POLICY acc_docs_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'accreditation-documents'
    AND (
      public.has_role(auth.uid(), 'super_admin')
      OR EXISTS (
        SELECT 1 FROM public.accreditation_applications a
        WHERE a.id::text = (storage.foldername(name))[1]
          AND a.created_by = auth.uid()
      )
    )
  );