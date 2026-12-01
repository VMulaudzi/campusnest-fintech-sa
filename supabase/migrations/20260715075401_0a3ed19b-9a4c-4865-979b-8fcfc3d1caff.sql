
-- Applicant + fee + approval columns
ALTER TABLE public.accreditation_applications
  ADD COLUMN IF NOT EXISTS company_name text,
  ADD COLUMN IF NOT EXISTS company_address text,
  ADD COLUMN IF NOT EXISTS contact_person text,
  ADD COLUMN IF NOT EXISTS contact_email text,
  ADD COLUMN IF NOT EXISTS contact_phone text,
  ADD COLUMN IF NOT EXISTS tax_pin text,
  ADD COLUMN IF NOT EXISTS num_students integer,
  ADD COLUMN IF NOT EXISTS single_rooms integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS double_rooms integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS fee_per_room numeric(12,2) DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS total_fee numeric(14,2) DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS payment_status text DEFAULT 'unpaid' NOT NULL,
  ADD COLUMN IF NOT EXISTS payment_reference text,
  ADD COLUMN IF NOT EXISTS paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS assessor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS supervisor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS supervisor_name text,
  ADD COLUMN IF NOT EXISTS supervisor_decision text,
  ADD COLUMN IF NOT EXISTS supervisor_notes text,
  ADD COLUMN IF NOT EXISTS supervisor_decided_at timestamptz;

-- Fee recompute trigger
CREATE OR REPLACE FUNCTION public.tg_compute_accreditation_fee()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.total_fee := COALESCE(NEW.fee_per_room,0) * (COALESCE(NEW.single_rooms,0) + COALESCE(NEW.double_rooms,0));
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS acc_app_compute_fee ON public.accreditation_applications;
CREATE TRIGGER acc_app_compute_fee
  BEFORE INSERT OR UPDATE OF fee_per_room, single_rooms, double_rooms
  ON public.accreditation_applications
  FOR EACH ROW EXECUTE FUNCTION public.tg_compute_accreditation_fee();

-- Documents: storage path column
ALTER TABLE public.accreditation_documents
  ADD COLUMN IF NOT EXISTS storage_path text,
  ADD COLUMN IF NOT EXISTS file_size_bytes bigint,
  ADD COLUMN IF NOT EXISTS mime_type text;

-- Storage policies for private bucket accreditation-documents
DROP POLICY IF EXISTS "acc_docs_read" ON storage.objects;
DROP POLICY IF EXISTS "acc_docs_insert" ON storage.objects;
DROP POLICY IF EXISTS "acc_docs_update" ON storage.objects;
DROP POLICY IF EXISTS "acc_docs_delete" ON storage.objects;

CREATE POLICY "acc_docs_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'accreditation-documents');

CREATE POLICY "acc_docs_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'accreditation-documents');

CREATE POLICY "acc_docs_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'accreditation-documents')
  WITH CHECK (bucket_id = 'accreditation-documents');

CREATE POLICY "acc_docs_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'accreditation-documents');
