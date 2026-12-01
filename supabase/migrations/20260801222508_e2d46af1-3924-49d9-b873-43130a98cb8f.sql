CREATE TABLE public.self_assessment_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  paddle_transaction_id text NOT NULL UNIQUE,
  paddle_customer_id text,
  price_id text NOT NULL,
  product_id text,
  amount_cents integer,
  currency text,
  status text NOT NULL DEFAULT 'completed',
  environment text NOT NULL DEFAULT 'sandbox',
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_self_assessment_purchases_user ON public.self_assessment_purchases(user_id, environment);

GRANT SELECT, UPDATE ON public.self_assessment_purchases TO authenticated;
GRANT ALL ON public.self_assessment_purchases TO service_role;

ALTER TABLE public.self_assessment_purchases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own self-assessment purchases"
  ON public.self_assessment_purchases FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users consume own self-assessment purchases"
  ON public.self_assessment_purchases FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE TRIGGER trg_self_assessment_purchases_updated_at
  BEFORE UPDATE ON public.self_assessment_purchases
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();