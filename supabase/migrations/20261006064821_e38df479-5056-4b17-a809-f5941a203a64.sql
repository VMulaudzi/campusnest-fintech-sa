ALTER TABLE public.university_agreements
  ADD COLUMN IF NOT EXISTS batch_id uuid,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'awaiting_provider',
  ADD COLUMN IF NOT EXISTS provider_signature_name text,
  ADD COLUMN IF NOT EXISTS provider_signature text,
  ADD COLUMN IF NOT EXISTS provider_signed_at timestamptz,
  ADD COLUMN IF NOT EXISTS provider_signed_by uuid,
  ADD COLUMN IF NOT EXISTS university_signature_name text,
  ADD COLUMN IF NOT EXISTS university_signature text,
  ADD COLUMN IF NOT EXISTS university_signed_at timestamptz,
  ADD COLUMN IF NOT EXISTS university_signed_by uuid;

UPDATE public.university_agreements SET status = 'awaiting_provider' WHERE status IS NULL;

CREATE OR REPLACE FUNCTION public.provider_sign_university_agreement(_id uuid, _name text, _signature text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.university_agreements%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.university_agreements WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Agreement not found'; END IF;
  IF r.accommodation_id IS NULL OR NOT public.owns_accommodation(r.accommodation_id) THEN
    RAISE EXCEPTION 'Only the provider of this residence can sign' USING ERRCODE = '42501';
  END IF;
  IF r.provider_signed_at IS NOT NULL THEN RAISE EXCEPTION 'Already signed by the provider'; END IF;
  IF coalesce(trim(_name), '') = '' OR coalesce(_signature, '') = '' THEN RAISE EXCEPTION 'Name and signature are required'; END IF;
  UPDATE public.university_agreements SET
    provider_signature_name = trim(_name), provider_signature = _signature,
    provider_signed_at = now(), provider_signed_by = auth.uid(), status = 'awaiting_university'
  WHERE id = _id;
END $$;

CREATE OR REPLACE FUNCTION public.university_countersign_agreement(_id uuid, _name text, _signature text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.university_agreements%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.university_agreements WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Agreement not found'; END IF;
  IF NOT public.can_manage_university(r.university_id) THEN
    RAISE EXCEPTION 'Only staff of this university can countersign' USING ERRCODE = '42501';
  END IF;
  IF r.provider_signed_at IS NULL THEN RAISE EXCEPTION 'The provider must sign first'; END IF;
  IF r.university_signed_at IS NOT NULL THEN RAISE EXCEPTION 'Already countersigned'; END IF;
  IF coalesce(trim(_name), '') = '' OR coalesce(_signature, '') = '' THEN RAISE EXCEPTION 'Name and signature are required'; END IF;
  UPDATE public.university_agreements SET
    university_signature_name = trim(_name), university_signature = _signature,
    university_signed_at = now(), university_signed_by = auth.uid(), status = 'fully_signed'
  WHERE id = _id;
END $$;

REVOKE ALL ON FUNCTION public.provider_sign_university_agreement(uuid, text, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.university_countersign_agreement(uuid, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.provider_sign_university_agreement(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.university_countersign_agreement(uuid, text, text) TO authenticated;

-- Providers must be able to open the agreement file for their residences
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='Providers read university agreements for their residences') THEN
    CREATE POLICY "Providers read university agreements for their residences" ON storage.objects
      FOR SELECT TO authenticated
      USING (bucket_id = 'university-agreements' AND EXISTS (
        SELECT 1 FROM public.university_agreements ua
        WHERE ua.file_path = storage.objects.name AND ua.accommodation_id IS NOT NULL AND public.owns_accommodation(ua.accommodation_id)));
  END IF;
END $$;