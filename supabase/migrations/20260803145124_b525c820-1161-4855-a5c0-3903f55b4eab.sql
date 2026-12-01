CREATE TABLE public.maintenance_forecast_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('room','common_area','building')),
  target_key text NOT NULL,
  target_label text NOT NULL,
  building_label text NOT NULL DEFAULT '',
  predicted_score integer NOT NULL DEFAULT 0,
  window_months integer NOT NULL DEFAULT 12,
  outcome text NOT NULL CHECK (outcome IN ('escalated','partly','not_escalated','too_early')),
  notes text,
  recorded_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_mff_target ON public.maintenance_forecast_feedback (target_type, target_key);
CREATE INDEX idx_mff_accommodation ON public.maintenance_forecast_feedback (accommodation_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.maintenance_forecast_feedback TO authenticated;
GRANT ALL ON public.maintenance_forecast_feedback TO service_role;

ALTER TABLE public.maintenance_forecast_feedback ENABLE ROW LEVEL SECURITY;

CREATE POLICY "View forecast feedback in scope"
ON public.maintenance_forecast_feedback FOR SELECT TO authenticated
USING (
  public.is_portfolio_admin()
  OR recorded_by = auth.uid()
  OR (accommodation_id IS NOT NULL AND public.can_view_building(accommodation_id))
);

CREATE POLICY "Add forecast feedback in scope"
ON public.maintenance_forecast_feedback FOR INSERT TO authenticated
WITH CHECK (
  recorded_by = auth.uid()
  AND (
    public.is_portfolio_admin()
    OR (accommodation_id IS NOT NULL AND public.can_view_building(accommodation_id))
  )
);

CREATE POLICY "Edit own forecast feedback"
ON public.maintenance_forecast_feedback FOR UPDATE TO authenticated
USING (public.is_portfolio_admin() OR recorded_by = auth.uid())
WITH CHECK (public.is_portfolio_admin() OR recorded_by = auth.uid());

CREATE POLICY "Delete own forecast feedback"
ON public.maintenance_forecast_feedback FOR DELETE TO authenticated
USING (public.is_portfolio_admin() OR recorded_by = auth.uid());

CREATE TRIGGER trg_mff_updated_at
BEFORE UPDATE ON public.maintenance_forecast_feedback
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();