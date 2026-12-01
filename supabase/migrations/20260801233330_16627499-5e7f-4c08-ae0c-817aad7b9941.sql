ALTER TABLE public.self_assessment_purchases
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz,
  ADD COLUMN IF NOT EXISTS refund_reason text,
  ADD COLUMN IF NOT EXISTS refunded_cents integer,
  ADD COLUMN IF NOT EXISTS flagged boolean NOT NULL DEFAULT false;

ALTER TABLE public.placement_charges
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz,
  ADD COLUMN IF NOT EXISTS refund_reason text;