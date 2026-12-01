ALTER TABLE public.analytics_report_deliveries
  ADD COLUMN IF NOT EXISTS delivery_status text,
  ADD COLUMN IF NOT EXISTS failure_reason text,
  ADD COLUMN IF NOT EXISTS bounce_type text,
  ADD COLUMN IF NOT EXISTS last_event_at timestamptz,
  ADD COLUMN IF NOT EXISTS events jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_report_deliveries_provider_ref
  ON public.analytics_report_deliveries (provider_ref);
CREATE INDEX IF NOT EXISTS idx_report_deliveries_email
  ON public.analytics_report_deliveries (lower(email));