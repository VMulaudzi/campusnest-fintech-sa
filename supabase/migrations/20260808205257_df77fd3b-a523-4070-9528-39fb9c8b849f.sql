-- 1) Bound anonymous analytics inserts
DROP POLICY IF EXISTS "anyone can record opportunity events" ON public.opportunity_events;

CREATE POLICY "anyone can record opportunity events"
ON public.opportunity_events
FOR INSERT
TO anon, authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.opportunities o
    WHERE o.id = opportunity_events.opportunity_id AND o.is_active
  )
  AND event_type IN ('view', 'click', 'impression')
  AND (session_id IS NULL OR (length(session_id) <= 64 AND session_id ~ '^[A-Za-z0-9_-]+$'))
  AND (referrer IS NULL OR (length(referrer) <= 500 AND referrer ~ '^https?://'))
  AND (user_id IS NULL OR user_id = auth.uid())
);

-- 2) Hide universities.submitted_by from ordinary signed-in users too
REVOKE SELECT ON public.universities FROM authenticated;
GRANT SELECT (id, name, short_code, province, institution_type, website, created_at, updated_at, verified)
  ON public.universities TO authenticated;
GRANT SELECT (submitted_by) ON public.universities TO service_role;