CREATE TABLE public.maintenance_digest_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL UNIQUE,
  frequency text NOT NULL DEFAULT 'off' CHECK (frequency IN ('off','weekly','monthly')),
  email_enabled boolean NOT NULL DEFAULT true,
  in_app_enabled boolean NOT NULL DEFAULT true,
  extra_recipients text[] NOT NULL DEFAULT '{}',
  window_months integer NOT NULL DEFAULT 6,
  last_sent_at timestamptz,
  next_due_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.maintenance_digest_settings TO authenticated;
GRANT ALL ON public.maintenance_digest_settings TO service_role;
ALTER TABLE public.maintenance_digest_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Own digest settings readable"
ON public.maintenance_digest_settings FOR SELECT TO authenticated
USING (owner_user_id = auth.uid() OR public.is_portfolio_admin());

CREATE POLICY "Own digest settings insert"
ON public.maintenance_digest_settings FOR INSERT TO authenticated
WITH CHECK (owner_user_id = auth.uid());

CREATE POLICY "Own digest settings update"
ON public.maintenance_digest_settings FOR UPDATE TO authenticated
USING (owner_user_id = auth.uid() OR public.is_portfolio_admin())
WITH CHECK (owner_user_id = auth.uid() OR public.is_portfolio_admin());

CREATE POLICY "Own digest settings delete"
ON public.maintenance_digest_settings FOR DELETE TO authenticated
USING (owner_user_id = auth.uid() OR public.is_portfolio_admin());

CREATE TRIGGER trg_mds_updated_at
BEFORE UPDATE ON public.maintenance_digest_settings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.maintenance_digest_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  buildings_covered integer NOT NULL DEFAULT 0,
  open_issues integer NOT NULL DEFAULT 0,
  recipients text[] NOT NULL DEFAULT '{}',
  channel text NOT NULL DEFAULT 'email',
  status text NOT NULL DEFAULT 'sent',
  summary text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_mdr_owner ON public.maintenance_digest_runs (owner_user_id, created_at DESC);

GRANT SELECT ON public.maintenance_digest_runs TO authenticated;
GRANT ALL ON public.maintenance_digest_runs TO service_role;
ALTER TABLE public.maintenance_digest_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Own digest runs readable"
ON public.maintenance_digest_runs FOR SELECT TO authenticated
USING (owner_user_id = auth.uid() OR public.is_portfolio_admin());