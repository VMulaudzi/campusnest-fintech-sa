CREATE TABLE public.provider_self_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  responses jsonb NOT NULL DEFAULT '{}'::jsonb,
  items_met integer NOT NULL DEFAULT 0,
  items_total integer NOT NULL DEFAULT 0,
  score_pct integer NOT NULL DEFAULT 0,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_self_assessments TO authenticated;
GRANT ALL ON public.provider_self_assessments TO service_role;

ALTER TABLE public.provider_self_assessments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage their own self-assessments"
  ON public.provider_self_assessments FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Portfolio admins can view self-assessments"
  ON public.provider_self_assessments FOR SELECT TO authenticated
  USING (public.is_portfolio_admin());

CREATE INDEX provider_self_assessments_user_created_idx
  ON public.provider_self_assessments (user_id, created_at DESC);

CREATE TRIGGER provider_self_assessments_set_updated_at
  BEFORE UPDATE ON public.provider_self_assessments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();