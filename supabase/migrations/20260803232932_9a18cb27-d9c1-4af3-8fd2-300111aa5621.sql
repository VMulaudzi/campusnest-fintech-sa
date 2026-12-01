CREATE TABLE public.pay_notification_prefs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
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

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pay_notification_prefs TO authenticated;
GRANT ALL ON public.pay_notification_prefs TO service_role;

ALTER TABLE public.pay_notification_prefs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage their own pay notification settings"
ON public.pay_notification_prefs
FOR ALL
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

CREATE TRIGGER pay_notification_prefs_set_updated_at
BEFORE UPDATE ON public.pay_notification_prefs
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();