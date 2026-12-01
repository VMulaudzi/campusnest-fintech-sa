ALTER TABLE public.pay_escrow_accounts
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'general';

ALTER TABLE public.pay_escrow_accounts
  DROP CONSTRAINT IF EXISTS pay_escrow_accounts_category_check;

ALTER TABLE public.pay_escrow_accounts
  ADD CONSTRAINT pay_escrow_accounts_category_check
  CHECK (category IN ('general','accommodation','living_allowance','tuition','books','transport','other'));

CREATE INDEX IF NOT EXISTS pay_escrow_accounts_scope_idx
  ON public.pay_escrow_accounts (funder_id, university_id, category, academic_year);