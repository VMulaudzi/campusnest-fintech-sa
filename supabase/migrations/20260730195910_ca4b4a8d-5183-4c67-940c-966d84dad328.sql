CREATE TABLE public.analytics_report_recipients (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  report_key text NOT NULL DEFAULT 'opportunity_analytics',
  full_name text NOT NULL,
  email text NOT NULL,
  organization text,
  role_note text,
  frequency text NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('weekly','monthly')),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (report_key, email)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.analytics_report_recipients TO authenticated;
GRANT ALL ON public.analytics_report_recipients TO service_role;

ALTER TABLE public.analytics_report_recipients ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage analytics report recipients"
ON public.analytics_report_recipients
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'));

CREATE TRIGGER analytics_report_recipients_updated_at
BEFORE UPDATE ON public.analytics_report_recipients
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();