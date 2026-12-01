ALTER TABLE public.pay_merchants
  ADD COLUMN IF NOT EXISTS merchant_code TEXT,
  ADD COLUMN IF NOT EXISTS bank_name TEXT,
  ADD COLUMN IF NOT EXISTS account_holder TEXT,
  ADD COLUMN IF NOT EXISTS account_number_last4 TEXT,
  ADD COLUMN IF NOT EXISTS branch_code TEXT,
  ADD COLUMN IF NOT EXISTS bank_status TEXT NOT NULL DEFAULT 'pending';

CREATE UNIQUE INDEX IF NOT EXISTS pay_merchants_merchant_code_key
  ON public.pay_merchants (lower(merchant_code))
  WHERE merchant_code IS NOT NULL;