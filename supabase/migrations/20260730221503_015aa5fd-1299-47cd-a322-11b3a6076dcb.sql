-- 1. Supporting documents for partner verification --------------------------
CREATE TABLE public.partner_verification_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  verification_id uuid NOT NULL REFERENCES public.partner_verifications(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  doc_type text NOT NULL,
  file_name text NOT NULL,
  file_path text NOT NULL,
  file_size bigint,
  mime_type text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.partner_verification_documents TO authenticated;
GRANT ALL ON public.partner_verification_documents TO service_role;

ALTER TABLE public.partner_verification_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pvd_owner_all" ON public.partner_verification_documents
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "pvd_reviewers_read" ON public.partner_verification_documents
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'));

CREATE TRIGGER partner_verification_documents_updated_at
  BEFORE UPDATE ON public.partner_verification_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX partner_verification_documents_verification_idx
  ON public.partner_verification_documents(verification_id);

-- Storage policies: files live under <auth.uid()>/...
CREATE POLICY "pvd_storage_owner_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'partner-verification-docs' AND (auth.uid()::text = (storage.foldername(name))[1]
         OR public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager')));

CREATE POLICY "pvd_storage_owner_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'partner-verification-docs' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "pvd_storage_owner_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'partner-verification-docs' AND auth.uid()::text = (storage.foldername(name))[1]);

-- 2. An accommodation can serve multiple institutions ------------------------
CREATE TABLE public.accommodation_universities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  distance_km numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (accommodation_id, university_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.accommodation_universities TO authenticated;
GRANT SELECT ON public.accommodation_universities TO anon;
GRANT ALL ON public.accommodation_universities TO service_role;

ALTER TABLE public.accommodation_universities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "acc_unis_read_all" ON public.accommodation_universities
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY "acc_unis_manage" ON public.accommodation_universities
  FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'manager')
    OR public.has_role(auth.uid(), 'accommodation_provider')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'manager')
    OR public.has_role(auth.uid(), 'accommodation_provider')
  );

CREATE TRIGGER accommodation_universities_updated_at
  BEFORE UPDATE ON public.accommodation_universities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX accommodation_universities_acc_idx ON public.accommodation_universities(accommodation_id);

-- Backfill from the existing single-campus link
INSERT INTO public.accommodation_universities (accommodation_id, university_id)
SELECT a.id, c.university_id
FROM public.accommodations a
JOIN public.campuses c ON c.id = a.campus_id
WHERE c.university_id IS NOT NULL
ON CONFLICT DO NOTHING;