CREATE TABLE public.provider_access_revocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  accommodation_name text,
  previous_owner_user_id uuid,
  previous_owner_label text,
  reason text NOT NULL,
  actor_user_id uuid DEFAULT auth.uid(),
  actor_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX provider_access_revocations_acc_idx ON public.provider_access_revocations (accommodation_id);
CREATE INDEX provider_access_revocations_created_idx ON public.provider_access_revocations (created_at DESC);

GRANT SELECT, INSERT ON public.provider_access_revocations TO authenticated;
GRANT ALL ON public.provider_access_revocations TO service_role;

ALTER TABLE public.provider_access_revocations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Portfolio admins can view provider access revocations"
ON public.provider_access_revocations FOR SELECT TO authenticated
USING (public.is_portfolio_admin());

CREATE POLICY "Portfolio admins can record provider access revocations"
ON public.provider_access_revocations FOR INSERT TO authenticated
WITH CHECK (public.is_portfolio_admin() AND actor_user_id = auth.uid());

ALTER TABLE public.provider_access_revocations
  ADD CONSTRAINT provider_access_revocations_reason_len CHECK (char_length(btrim(reason)) BETWEEN 5 AND 1000);