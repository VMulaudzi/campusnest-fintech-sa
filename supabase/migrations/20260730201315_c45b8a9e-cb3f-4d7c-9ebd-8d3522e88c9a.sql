CREATE TABLE public.analytics_report_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_key text NOT NULL,
  frequency text NOT NULL DEFAULT 'manual',
  trigger_source text NOT NULL DEFAULT 'manual',
  period_label text,
  status text NOT NULL DEFAULT 'running',
  recipient_count integer NOT NULL DEFAULT 0,
  sent_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  subject text,
  error text,
  triggered_by uuid,
  triggered_by_email text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.analytics_report_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.analytics_report_runs(id) ON DELETE CASCADE,
  recipient_id uuid,
  full_name text,
  email text NOT NULL,
  organization text,
  frequency text,
  status text NOT NULL DEFAULT 'pending',
  provider_ref text,
  error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_report_runs_key_started ON public.analytics_report_runs (report_key, started_at DESC);
CREATE INDEX idx_report_deliveries_run ON public.analytics_report_deliveries (run_id);

GRANT SELECT ON public.analytics_report_runs TO authenticated;
GRANT SELECT ON public.analytics_report_deliveries TO authenticated;
GRANT ALL ON public.analytics_report_runs TO service_role;
GRANT ALL ON public.analytics_report_deliveries TO service_role;

ALTER TABLE public.analytics_report_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_report_deliveries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "report_runs_read_admins" ON public.analytics_report_runs
FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'manager')
  OR public.has_role(auth.uid(), 'finance_officer')
);

CREATE POLICY "report_deliveries_read_admins" ON public.analytics_report_deliveries
FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'manager')
  OR public.has_role(auth.uid(), 'finance_officer')
);