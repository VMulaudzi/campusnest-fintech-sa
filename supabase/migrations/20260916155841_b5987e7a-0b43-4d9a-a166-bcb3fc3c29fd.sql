ALTER TABLE public.pay_escrow_accounts
  ADD COLUMN IF NOT EXISTS bank_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS bank_partner_id uuid REFERENCES public.pay_bank_partners(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS bank_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS bank_verified_by uuid;

ALTER TABLE public.pay_merchants
  ADD COLUMN IF NOT EXISTS bank_partner_id uuid REFERENCES public.pay_bank_partners(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS bank_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS bank_verified_by uuid;

ALTER TABLE public.pay_student_funding_profiles
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz,
  ADD COLUMN IF NOT EXISTS suspended_by uuid;