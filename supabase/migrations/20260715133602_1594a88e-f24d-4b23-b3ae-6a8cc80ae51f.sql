CREATE TABLE public.notification_branding (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton boolean NOT NULL DEFAULT true UNIQUE,
  sender_name text NOT NULL DEFAULT 'CampusNest Maintenance',
  sign_off text NOT NULL DEFAULT E'Thanks,\nCampusNest Team',
  logo_url text,
  brand_color text NOT NULL DEFAULT '#0f766e',
  contact_email text,
  contact_phone text,
  contact_site text,
  email_subject_template text NOT NULL DEFAULT '[Maintenance] {{title}}',
  email_body_template text NOT NULL DEFAULT E'Hi {{provider_contact}},\n\nYou have been assigned a new maintenance job:\n• {{title}}\n• Ref: {{ref}}\n• Status: {{status}}\n{{notes_block}}\nPlease confirm receipt and share an ETA.\n\n{{sign_off}}\n{{contact_block}}',
  whatsapp_body_template text NOT NULL DEFAULT E'Hi {{provider_contact}},\nYou''ve been assigned a maintenance job:\n• {{title}}\n• Ref: {{ref}}\n{{notes_line}}\nPlease confirm receipt and share an ETA. Thanks!\n— {{sender_name}}',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

GRANT SELECT, INSERT, UPDATE ON public.notification_branding TO authenticated;
GRANT ALL ON public.notification_branding TO service_role;

ALTER TABLE public.notification_branding ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins read notification branding"
  ON public.notification_branding FOR SELECT
  TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'campus_admin'::app_role));

CREATE POLICY "Super admins manage notification branding"
  ON public.notification_branding FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

CREATE OR REPLACE FUNCTION public.set_notification_branding_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER notification_branding_set_updated_at
  BEFORE UPDATE ON public.notification_branding
  FOR EACH ROW EXECUTE FUNCTION public.set_notification_branding_updated_at();

INSERT INTO public.notification_branding (singleton) VALUES (true)
  ON CONFLICT (singleton) DO NOTHING;