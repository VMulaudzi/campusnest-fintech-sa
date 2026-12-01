CREATE TABLE public.rent_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  payer_user_id uuid,
  amount numeric(12,2) NOT NULL,
  currency text NOT NULL DEFAULT 'ZAR',
  paddle_transaction_id text UNIQUE,
  status text NOT NULL DEFAULT 'pending',
  environment text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_rent_payments_invoice ON public.rent_payments(invoice_id);
CREATE INDEX idx_rent_payments_student ON public.rent_payments(student_id);

GRANT SELECT ON public.rent_payments TO authenticated;
GRANT ALL ON public.rent_payments TO service_role;

ALTER TABLE public.rent_payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "student reads own rent payments" ON public.rent_payments
  FOR SELECT TO authenticated
  USING (public.is_student_owner(student_id));

CREATE POLICY "finance reads rent payments" ON public.rent_payments
  FOR SELECT TO authenticated
  USING (public.is_portfolio_admin() OR public.has_role(auth.uid(), 'finance_officer'::app_role));

CREATE TRIGGER trg_rent_payments_touch BEFORE UPDATE ON public.rent_payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();