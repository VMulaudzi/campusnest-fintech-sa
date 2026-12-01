CREATE TABLE public.opportunity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('view','click')),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  session_id text,
  referrer text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_opportunity_events_opp ON public.opportunity_events (opportunity_id, event_type, created_at DESC);

GRANT INSERT ON public.opportunity_events TO anon, authenticated;
GRANT SELECT ON public.opportunity_events TO authenticated;
GRANT ALL ON public.opportunity_events TO service_role;

ALTER TABLE public.opportunity_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anyone can record opportunity events"
  ON public.opportunity_events FOR INSERT TO anon, authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.opportunities o WHERE o.id = opportunity_id AND o.is_active)
  );

CREATE POLICY "reviewers read opportunity events"
  ON public.opportunity_events FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'finance_officer')
    OR public.has_role(auth.uid(), 'manager')
    OR EXISTS (
      SELECT 1 FROM public.opportunities o
      WHERE o.id = opportunity_events.opportunity_id
        AND (o.posted_by = auth.uid() OR public.owns_employer_org(o.employer_id))
    )
  );

CREATE OR REPLACE FUNCTION public.opportunity_analytics(_days integer DEFAULT 30)
RETURNS TABLE (
  opportunity_id uuid,
  title text,
  provider_org text,
  type text,
  is_active boolean,
  created_at timestamptz,
  views bigint,
  unique_viewers bigint,
  clicks bigint,
  applications bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH since AS (SELECT now() - make_interval(days => greatest(coalesce(_days, 30), 1)) AS ts),
  visible AS (
    SELECT o.* FROM public.opportunities o
    WHERE public.has_role(auth.uid(), 'super_admin')
       OR public.has_role(auth.uid(), 'finance_officer')
       OR public.has_role(auth.uid(), 'manager')
       OR o.posted_by = auth.uid()
       OR public.owns_employer_org(o.employer_id)
  )
  SELECT
    v.id,
    v.title,
    v.provider_org,
    v.type::text,
    v.is_active,
    v.created_at,
    coalesce(count(*) FILTER (WHERE e.event_type = 'view'), 0)::bigint,
    coalesce(count(DISTINCT coalesce(e.user_id::text, e.session_id)) FILTER (WHERE e.event_type = 'view'), 0)::bigint,
    coalesce(count(*) FILTER (WHERE e.event_type = 'click'), 0)::bigint,
    (SELECT count(*) FROM public.opportunity_applications a
       WHERE a.opportunity_id = v.id AND a.created_at >= (SELECT ts FROM since))::bigint
  FROM visible v
  LEFT JOIN public.opportunity_events e
    ON e.opportunity_id = v.id AND e.created_at >= (SELECT ts FROM since)
  WHERE auth.uid() IS NOT NULL
  GROUP BY v.id, v.title, v.provider_org, v.type, v.is_active, v.created_at
  ORDER BY 7 DESC, v.created_at DESC
$$;

REVOKE ALL ON FUNCTION public.opportunity_analytics(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.opportunity_analytics(integer) TO authenticated;