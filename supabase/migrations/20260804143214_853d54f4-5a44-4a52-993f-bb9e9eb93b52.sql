CREATE TABLE public.thrive_alert_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_id uuid NOT NULL REFERENCES public.thrive_risk_alerts(id) ON DELETE CASCADE,
  action text NOT NULL DEFAULT 'reassigned',
  previous_advisor text,
  previous_assigned_to uuid,
  new_advisor text,
  new_assigned_to uuid,
  reason text,
  actor_id uuid DEFAULT auth.uid(),
  actor_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.thrive_alert_audit TO authenticated;
GRANT ALL ON public.thrive_alert_audit TO service_role;

ALTER TABLE public.thrive_alert_audit ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Support staff can view thrive alert audit"
ON public.thrive_alert_audit FOR SELECT TO authenticated
USING (public.can_view_support());

CREATE POLICY "Support staff can record thrive alert audit"
ON public.thrive_alert_audit FOR INSERT TO authenticated
WITH CHECK (public.can_manage_support() AND (actor_id IS NULL OR actor_id = auth.uid()));

CREATE INDEX idx_thrive_alert_audit_alert ON public.thrive_alert_audit(alert_id, created_at DESC);