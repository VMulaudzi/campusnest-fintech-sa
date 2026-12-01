ALTER TABLE public.pay_schedules
  ADD COLUMN IF NOT EXISTS manual_release boolean NOT NULL DEFAULT false;

ALTER TABLE public.pay_authorizations
  ADD COLUMN IF NOT EXISTS funder_directed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS funder_direction_reason text,
  ADD COLUMN IF NOT EXISTS funder_directed_by uuid,
  ADD COLUMN IF NOT EXISTS funder_directed_at timestamptz,
  ADD COLUMN IF NOT EXISTS qr_token text,
  ADD COLUMN IF NOT EXISTS qr_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS merchant_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS merchant_confirmed_by uuid;

CREATE UNIQUE INDEX IF NOT EXISTS pay_authorizations_qr_token_key
  ON public.pay_authorizations (qr_token) WHERE qr_token IS NOT NULL;

CREATE OR REPLACE FUNCTION public.can_direct_student_funds(_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_pay_operator() OR public.funds_student(_student_id);
$$;

REVOKE ALL ON FUNCTION public.can_direct_student_funds(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_direct_student_funds(uuid) TO authenticated, service_role;