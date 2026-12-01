CREATE TABLE public.provider_notification_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL UNIQUE,
  sender_name text,
  sign_off text,
  email_subject_template text,
  email_body_template text,
  whatsapp_body_template text,
  channels text[] NOT NULL DEFAULT ARRAY['email','whatsapp']::text[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_notification_settings TO authenticated;
GRANT ALL ON public.provider_notification_settings TO service_role;

ALTER TABLE public.provider_notification_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage their notification settings"
ON public.provider_notification_settings
FOR ALL
TO authenticated
USING (owner_user_id = auth.uid())
WITH CHECK (owner_user_id = auth.uid());

CREATE POLICY "Admins read provider notification settings"
ON public.provider_notification_settings
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'super_admin'::app_role) OR public.has_role(auth.uid(), 'campus_admin'::app_role));

CREATE TRIGGER provider_notification_settings_set_updated_at
BEFORE UPDATE ON public.provider_notification_settings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();