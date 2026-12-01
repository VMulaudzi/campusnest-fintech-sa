CREATE TABLE public.thrive_notification_prefs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  email boolean NOT NULL DEFAULT true,
  sms boolean NOT NULL DEFAULT false,
  in_portal boolean NOT NULL DEFAULT true,
  email_subject_template text,
  email_body_template text,
  sms_body_template text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, event_type)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.thrive_notification_prefs TO authenticated;
GRANT ALL ON public.thrive_notification_prefs TO service_role;

ALTER TABLE public.thrive_notification_prefs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage their own Thrive notification prefs"
ON public.thrive_notification_prefs FOR ALL TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

CREATE TRIGGER trg_thrive_notification_prefs_updated_at
BEFORE UPDATE ON public.thrive_notification_prefs
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.thrive_escalation_settings (
  id text PRIMARY KEY DEFAULT 'global',
  enabled boolean NOT NULL DEFAULT true,
  reminder_lead_days integer NOT NULL DEFAULT 2 CHECK (reminder_lead_days BETWEEN 0 AND 30),
  escalate_after_days integer NOT NULL DEFAULT 1 CHECK (escalate_after_days BETWEEN 0 AND 30),
  notify_student boolean NOT NULL DEFAULT false,
  escalation_emails text[] NOT NULL DEFAULT '{}',
  escalation_phones text[] NOT NULL DEFAULT '{}',
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT thrive_escalation_settings_single_row CHECK (id = 'global')
);

GRANT SELECT, INSERT, UPDATE ON public.thrive_escalation_settings TO authenticated;
GRANT ALL ON public.thrive_escalation_settings TO service_role;

ALTER TABLE public.thrive_escalation_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Support staff read Thrive escalation settings"
ON public.thrive_escalation_settings FOR SELECT TO authenticated
USING (public.can_manage_support());

CREATE POLICY "Support staff insert Thrive escalation settings"
ON public.thrive_escalation_settings FOR INSERT TO authenticated
WITH CHECK (public.can_manage_support());

CREATE POLICY "Support staff update Thrive escalation settings"
ON public.thrive_escalation_settings FOR UPDATE TO authenticated
USING (public.can_manage_support())
WITH CHECK (public.can_manage_support());

CREATE TRIGGER trg_thrive_escalation_settings_updated_at
BEFORE UPDATE ON public.thrive_escalation_settings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.thrive_escalation_settings (id) VALUES ('global')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE public.thrive_alert_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_id uuid NOT NULL REFERENCES public.thrive_risk_alerts(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  recipients integer NOT NULL DEFAULT 0,
  channels_sent integer NOT NULL DEFAULT 0,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (alert_id, event_type)
);

GRANT SELECT ON public.thrive_alert_notifications TO authenticated;
GRANT ALL ON public.thrive_alert_notifications TO service_role;

ALTER TABLE public.thrive_alert_notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Support staff read Thrive alert notification log"
ON public.thrive_alert_notifications FOR SELECT TO authenticated
USING (public.can_manage_support());

CREATE TRIGGER trg_thrive_alert_notifications_updated_at
BEFORE UPDATE ON public.thrive_alert_notifications
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_thrive_alert_notifications_alert ON public.thrive_alert_notifications (alert_id);