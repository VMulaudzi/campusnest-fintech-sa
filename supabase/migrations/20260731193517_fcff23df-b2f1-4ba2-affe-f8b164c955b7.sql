
ALTER TABLE public.ledger_transactions
  ADD COLUMN IF NOT EXISTS maintenance_request_id uuid REFERENCES public.maintenance_requests(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS counterparty text;

CREATE UNIQUE INDEX IF NOT EXISTS ledger_transactions_maintenance_unique
  ON public.ledger_transactions (maintenance_request_id)
  WHERE maintenance_request_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.reconciliation_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL CHECK (scope IN ('institution','student')),
  maintenance_request_id uuid REFERENCES public.maintenance_requests(id) ON DELETE CASCADE,
  ledger_transaction_id uuid REFERENCES public.ledger_transactions(id) ON DELETE SET NULL,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE CASCADE,
  university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL,
  student_id uuid REFERENCES public.students(id) ON DELETE CASCADE,
  income_amount numeric NOT NULL DEFAULT 0,
  expenditure_amount numeric NOT NULL DEFAULT 0,
  variance_amount numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewing','reconciled','disputed')),
  reason text,
  notes text,
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.reconciliation_flags TO authenticated;
GRANT ALL ON public.reconciliation_flags TO service_role;

ALTER TABLE public.reconciliation_flags ENABLE ROW LEVEL SECURITY;

CREATE POLICY "recon flags staff manage" ON public.reconciliation_flags
  FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(),'super_admin')
    OR public.has_role(auth.uid(),'campus_admin')
    OR public.has_role(auth.uid(),'manager')
  )
  WITH CHECK (
    public.has_role(auth.uid(),'super_admin')
    OR public.has_role(auth.uid(),'campus_admin')
    OR public.has_role(auth.uid(),'manager')
  );

CREATE POLICY "recon flags provider read" ON public.reconciliation_flags
  FOR SELECT TO authenticated
  USING (accommodation_id IS NOT NULL AND public.owns_accommodation(accommodation_id));

CREATE POLICY "recon flags provider update" ON public.reconciliation_flags
  FOR UPDATE TO authenticated
  USING (accommodation_id IS NOT NULL AND public.owns_accommodation(accommodation_id))
  WITH CHECK (accommodation_id IS NOT NULL AND public.owns_accommodation(accommodation_id));

CREATE POLICY "recon flags student read" ON public.reconciliation_flags
  FOR SELECT TO authenticated
  USING (student_id IS NOT NULL AND public.is_student_owner(student_id));

CREATE TRIGGER trg_recon_flags_updated_at
  BEFORE UPDATE ON public.reconciliation_flags
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.tg_maintenance_finance_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _amount numeric;
  _txn_id uuid;
  _tech text;
  _uni record;
  _income numeric;
BEGIN
  IF NEW.completion_approved_at IS NULL OR (TG_OP = 'UPDATE' AND OLD.completion_approved_at IS NOT NULL) THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NEW.final_cost, SUM(ci.line_total), 0)
    INTO _amount
    FROM public.maintenance_cost_items ci
   WHERE ci.request_id = NEW.id;

  _amount := COALESCE(_amount, 0);
  _tech := COALESCE(NULLIF(NEW.completed_by_name, ''), 'Unassigned technician');

  INSERT INTO public.ledger_transactions (
    txn_date, direction, source, amount, description,
    accommodation_id, student_id, reference, maintenance_request_id, counterparty
  ) VALUES (
    COALESCE(NEW.completion_approved_at::date, CURRENT_DATE),
    'expense', 'maintenance_payment', _amount,
    'Maintenance closed: ' || NEW.title || ' — technician ' || _tech
      || CASE WHEN NEW.provider_notes IS NOT NULL AND NEW.provider_notes <> ''
              THEN ' — ' || left(NEW.provider_notes, 240) ELSE '' END,
    NEW.accommodation_id, NEW.student_id, 'MAINT-' || NEW.id::text, NEW.id, _tech
  )
  ON CONFLICT (maintenance_request_id) WHERE maintenance_request_id IS NOT NULL
  DO UPDATE SET amount = EXCLUDED.amount, description = EXCLUDED.description, counterparty = EXCLUDED.counterparty
  RETURNING id INTO _txn_id;

  -- Institution-side reconciliation flag(s)
  FOR _uni IN
    SELECT DISTINCT au.university_id
      FROM public.accommodation_universities au
     WHERE au.accommodation_id = NEW.accommodation_id
  LOOP
    SELECT COALESCE(SUM(i.amount), 0) INTO _income
      FROM public.invoices i
     WHERE i.accommodation_id = NEW.accommodation_id;

    INSERT INTO public.reconciliation_flags (
      scope, maintenance_request_id, ledger_transaction_id, accommodation_id, university_id,
      income_amount, expenditure_amount, variance_amount, reason
    ) VALUES (
      'institution', NEW.id, _txn_id, NEW.accommodation_id, _uni.university_id,
      _income, _amount, _income - _amount,
      'Maintenance expenditure posted on job close — verify against residence income'
    );
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM public.accommodation_universities au WHERE au.accommodation_id = NEW.accommodation_id
  ) THEN
    SELECT COALESCE(SUM(i.amount), 0) INTO _income
      FROM public.invoices i
     WHERE i.accommodation_id = NEW.accommodation_id;

    INSERT INTO public.reconciliation_flags (
      scope, maintenance_request_id, ledger_transaction_id, accommodation_id,
      income_amount, expenditure_amount, variance_amount, reason
    ) VALUES (
      'institution', NEW.id, _txn_id, NEW.accommodation_id,
      _income, _amount, _income - _amount,
      'Maintenance expenditure posted on job close — verify against residence income'
    );
  END IF;

  -- Student-side reconciliation flag
  IF NEW.student_id IS NOT NULL THEN
    SELECT COALESCE(SUM(i.amount), 0) INTO _income
      FROM public.invoices i
     WHERE i.student_id = NEW.student_id;

    INSERT INTO public.reconciliation_flags (
      scope, maintenance_request_id, ledger_transaction_id, accommodation_id, student_id,
      income_amount, expenditure_amount, variance_amount, reason
    ) VALUES (
      'student', NEW.id, _txn_id, NEW.accommodation_id, NEW.student_id,
      _income, _amount, _income - _amount,
      'Maintenance cost attributed to student room — confirm recoverable vs landlord expense'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_maintenance_finance_sync ON public.maintenance_requests;
CREATE TRIGGER trg_maintenance_finance_sync
  AFTER UPDATE OF completion_approved_at ON public.maintenance_requests
  FOR EACH ROW EXECUTE FUNCTION public.tg_maintenance_finance_sync();

REVOKE ALL ON FUNCTION public.tg_maintenance_finance_sync() FROM PUBLIC, anon, authenticated;
