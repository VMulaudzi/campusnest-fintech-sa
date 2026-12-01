-- ============ Funding batches ============
CREATE TABLE public.pay_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  title text,
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  funder_id uuid REFERENCES public.funders(id) ON DELETE SET NULL,
  programme_code text,
  period_month date NOT NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','changes_uploaded','validated','awaiting_university_approval',
      'university_approved','funding_loaded','awaiting_student_release','payment_processing',
      'paid','reconciled','rejected','partially_approved','suspended','failed','reversed',
      'expired','under_review')),
  is_initial_register boolean NOT NULL DEFAULT false,
  prepared_by uuid,
  prepared_at timestamptz NOT NULL DEFAULT now(),
  submitted_by uuid,
  submitted_at timestamptz,
  approved_by uuid,
  approved_at timestamptz,
  rejected_by uuid,
  rejected_at timestamptz,
  decision_reason text,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (university_id, period_month)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pay_batches TO authenticated;
GRANT ALL ON public.pay_batches TO service_role;
ALTER TABLE public.pay_batches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "batch admins manage all"
  ON public.pay_batches FOR ALL TO authenticated
  USING (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin'))
  WITH CHECK (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin'));

CREATE POLICY "university team reads own batches"
  ON public.pay_batches FOR SELECT TO authenticated
  USING (public.can_manage_university(university_id));

CREATE POLICY "university team creates own batches"
  ON public.pay_batches FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_university(university_id));

CREATE POLICY "university team updates own batches"
  ON public.pay_batches FOR UPDATE TO authenticated
  USING (public.can_manage_university(university_id))
  WITH CHECK (public.can_manage_university(university_id));

-- ============ Batch lines ============
CREATE TABLE public.pay_batch_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.pay_batches(id) ON DELETE CASCADE,
  source_row integer,
  record_action text NOT NULL DEFAULT 'add'
    CHECK (record_action IN ('add','amend','suspend','reinstate','terminate')),
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  student_number text,
  id_number text,
  full_name text NOT NULL,
  mobile_number text,
  email text,
  funder_id uuid REFERENCES public.funders(id) ON DELETE SET NULL,
  funder_code text,
  university_code text,
  programme_code text,
  category text NOT NULL
    CHECK (category IN ('accommodation','living','transport','tuition','books','other')),
  amount numeric(12,2) NOT NULL DEFAULT 0,
  approved_amount numeric(12,2),
  period_month date NOT NULL,
  start_date date,
  end_date date,
  recurring boolean NOT NULL DEFAULT true,
  beneficiary_code text,
  beneficiary_name text,
  merchant_id uuid REFERENCES public.pay_merchants(id) ON DELETE SET NULL,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  student_bank_status text NOT NULL DEFAULT 'pending'
    CHECK (student_bank_status IN ('verified','pending','failed','not_applicable')),
  invoice_reference text,
  academic_term text,
  funder_approval_required boolean NOT NULL DEFAULT false,
  funder_approval_status text NOT NULL DEFAULT 'not_applicable'
    CHECK (funder_approval_status IN ('not_applicable','pending','approved','rejected')),
  sponsor_reference text NOT NULL,
  amendment_reason text,
  effective_date date,
  supporting_document_reference text,
  payment_purpose text,
  carried_forward boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','valid','invalid','approved','rejected','loaded','suspended','terminated')),
  validation_errors jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX pay_batch_items_batch_idx ON public.pay_batch_items(batch_id);
CREATE INDEX pay_batch_items_student_idx ON public.pay_batch_items(student_id);
CREATE UNIQUE INDEX pay_batch_items_unique_alloc
  ON public.pay_batch_items (
    coalesce(funder_id::text,'-'),
    lower(coalesce(student_number, id_number, full_name)),
    category,
    period_month,
    lower(sponsor_reference)
  ) WHERE status <> 'invalid';

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pay_batch_items TO authenticated;
GRANT ALL ON public.pay_batch_items TO service_role;
ALTER TABLE public.pay_batch_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "batch item admins manage all"
  ON public.pay_batch_items FOR ALL TO authenticated
  USING (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin'))
  WITH CHECK (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin'));

CREATE POLICY "university team manages own batch items"
  ON public.pay_batch_items FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.pay_batches b WHERE b.id = batch_id AND public.can_manage_university(b.university_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.pay_batches b WHERE b.id = batch_id AND public.can_manage_university(b.university_id)));

-- ============ Validation errors ============
CREATE TABLE public.pay_upload_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.pay_batches(id) ON DELETE CASCADE,
  row_number integer NOT NULL,
  field text,
  reason text NOT NULL,
  correction text,
  raw jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX pay_upload_errors_batch_idx ON public.pay_upload_errors(batch_id);
GRANT SELECT, INSERT, DELETE ON public.pay_upload_errors TO authenticated;
GRANT ALL ON public.pay_upload_errors TO service_role;
ALTER TABLE public.pay_upload_errors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "upload error admins manage all"
  ON public.pay_upload_errors FOR ALL TO authenticated
  USING (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin'))
  WITH CHECK (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin'));

CREATE POLICY "university team sees own upload errors"
  ON public.pay_upload_errors FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.pay_batches b WHERE b.id = batch_id AND public.can_manage_university(b.university_id)));

-- ============ Batch history ============
CREATE TABLE public.pay_batch_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES public.pay_batches(id) ON DELETE CASCADE,
  actor_id uuid,
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX pay_batch_events_batch_idx ON public.pay_batch_events(batch_id);
GRANT SELECT, INSERT ON public.pay_batch_events TO authenticated;
GRANT ALL ON public.pay_batch_events TO service_role;
ALTER TABLE public.pay_batch_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "batch event admins read all"
  ON public.pay_batch_events FOR SELECT TO authenticated
  USING (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin'));

CREATE POLICY "university team reads own batch events"
  ON public.pay_batch_events FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.pay_batches b WHERE b.id = batch_id AND public.can_manage_university(b.university_id)));

CREATE POLICY "batch event insert by batch owner"
  ON public.pay_batch_events FOR INSERT TO authenticated
  WITH CHECK (
    public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin')
    OR EXISTS (SELECT 1 FROM public.pay_batches b WHERE b.id = batch_id AND public.can_manage_university(b.university_id))
  );

-- ============ Timestamps ============
CREATE TRIGGER pay_batches_touch BEFORE UPDATE ON public.pay_batches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER pay_batch_items_touch BEFORE UPDATE ON public.pay_batch_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ Maker-checker ============
CREATE OR REPLACE FUNCTION public.tg_pay_batch_maker_checker()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'university_approved' AND coalesce(OLD.status,'') <> 'university_approved' THEN
    NEW.approved_by := coalesce(NEW.approved_by, auth.uid());
    NEW.approved_at := coalesce(NEW.approved_at, now());
    IF NEW.approved_by IS NOT NULL
       AND (NEW.approved_by = OLD.prepared_by OR NEW.approved_by = OLD.submitted_by)
       AND NOT public.is_portfolio_admin() THEN
      RAISE EXCEPTION 'You cannot approve a batch you prepared or submitted.';
    END IF;
    IF OLD.status <> 'awaiting_university_approval' THEN
      RAISE EXCEPTION 'This batch is not awaiting approval.';
    END IF;
    IF NOT (public.is_portfolio_admin()
            OR public.has_role(auth.uid(),'university_approver')
            OR public.has_role(auth.uid(),'campus_admin')) THEN
      RAISE EXCEPTION 'Only a University Approver may approve a funding batch.';
    END IF;
  END IF;

  IF NEW.status = 'rejected' AND coalesce(OLD.status,'') <> 'rejected' THEN
    NEW.rejected_by := coalesce(NEW.rejected_by, auth.uid());
    NEW.rejected_at := coalesce(NEW.rejected_at, now());
    IF coalesce(btrim(NEW.decision_reason),'') = '' THEN
      RAISE EXCEPTION 'Give a reason when rejecting a batch.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_pay_batch_maker_checker() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER pay_batches_maker_checker BEFORE UPDATE ON public.pay_batches
  FOR EACH ROW EXECUTE FUNCTION public.tg_pay_batch_maker_checker();