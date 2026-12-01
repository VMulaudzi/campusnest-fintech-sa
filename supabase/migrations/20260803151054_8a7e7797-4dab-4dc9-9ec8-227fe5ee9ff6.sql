CREATE TABLE public.maintenance_alert_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL UNIQUE,
  enabled boolean NOT NULL DEFAULT false,
  open_threshold integer NOT NULL DEFAULT 5,
  urgent_threshold integer NOT NULL DEFAULT 2,
  score_threshold integer NOT NULL DEFAULT 60,
  email_enabled boolean NOT NULL DEFAULT true,
  in_app_enabled boolean NOT NULL DEFAULT true,
  extra_recipients text[] NOT NULL DEFAULT '{}',
  cooldown_hours integer NOT NULL DEFAULT 24,
  last_checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT maintenance_alert_settings_open_chk CHECK (open_threshold BETWEEN 1 AND 500),
  CONSTRAINT maintenance_alert_settings_urgent_chk CHECK (urgent_threshold BETWEEN 1 AND 500),
  CONSTRAINT maintenance_alert_settings_score_chk CHECK (score_threshold BETWEEN 1 AND 100),
  CONSTRAINT maintenance_alert_settings_cooldown_chk CHECK (cooldown_hours BETWEEN 1 AND 720)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.maintenance_alert_settings TO authenticated;
GRANT ALL ON public.maintenance_alert_settings TO service_role;
ALTER TABLE public.maintenance_alert_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Own maintenance alert settings readable" ON public.maintenance_alert_settings
  FOR SELECT TO authenticated USING (owner_user_id = auth.uid() OR public.is_portfolio_admin());
CREATE POLICY "Own maintenance alert settings insert" ON public.maintenance_alert_settings
  FOR INSERT TO authenticated WITH CHECK (owner_user_id = auth.uid());
CREATE POLICY "Own maintenance alert settings update" ON public.maintenance_alert_settings
  FOR UPDATE TO authenticated USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE POLICY "Own maintenance alert settings delete" ON public.maintenance_alert_settings
  FOR DELETE TO authenticated USING (owner_user_id = auth.uid() OR public.is_portfolio_admin());

CREATE TRIGGER maintenance_alert_settings_updated_at
  BEFORE UPDATE ON public.maintenance_alert_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.maintenance_alert_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  building_name text NOT NULL,
  open_count integer NOT NULL DEFAULT 0,
  urgent_count integer NOT NULL DEFAULT 0,
  risk_score integer NOT NULL DEFAULT 0,
  breached text[] NOT NULL DEFAULT '{}',
  channel text NOT NULL DEFAULT 'in_app',
  status text NOT NULL DEFAULT 'sent',
  recipients text[] NOT NULL DEFAULT '{}',
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.maintenance_alert_events TO authenticated;
GRANT ALL ON public.maintenance_alert_events TO service_role;
ALTER TABLE public.maintenance_alert_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Own maintenance alert events readable" ON public.maintenance_alert_events
  FOR SELECT TO authenticated USING (owner_user_id = auth.uid() OR public.is_portfolio_admin());

CREATE INDEX maintenance_alert_events_owner_created_idx
  ON public.maintenance_alert_events (owner_user_id, created_at DESC);
CREATE INDEX maintenance_alert_events_building_created_idx
  ON public.maintenance_alert_events (accommodation_id, created_at DESC);