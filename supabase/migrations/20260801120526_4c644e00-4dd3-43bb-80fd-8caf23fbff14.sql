CREATE TABLE IF NOT EXISTS public.usage_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  session_id text,
  user_id uuid,
  event_type text NOT NULL DEFAULT 'page_view',
  path text,
  referrer text,
  device text,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb
);

GRANT INSERT ON public.usage_events TO anon, authenticated;
GRANT SELECT ON public.usage_events TO authenticated;
GRANT ALL ON public.usage_events TO service_role;

ALTER TABLE public.usage_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "usage_events_insert_self" ON public.usage_events;
CREATE POLICY "usage_events_insert_self" ON public.usage_events
  FOR INSERT TO anon, authenticated
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());

DROP POLICY IF EXISTS "usage_events_select_super_admin" ON public.usage_events;
CREATE POLICY "usage_events_select_super_admin" ON public.usage_events
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

CREATE INDEX IF NOT EXISTS usage_events_occurred_at_idx ON public.usage_events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS usage_events_session_idx ON public.usage_events (session_id, occurred_at);
CREATE INDEX IF NOT EXISTS usage_events_user_idx ON public.usage_events (user_id, occurred_at);

CREATE OR REPLACE FUNCTION public.platform_usage_overview(_from date, _to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb;
  from_ts timestamptz := _from::timestamptz;
  to_ts timestamptz := (_to + 1)::timestamptz;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Not authorised';
  END IF;

  SELECT jsonb_build_object(
    'range', jsonb_build_object('from', _from, 'to', _to),

    'totals', (
      SELECT jsonb_build_object(
        'total_users', (SELECT count(*) FROM public.profiles),
        'total_students', (SELECT count(*) FROM public.user_roles WHERE role = 'student'),
        'new_users', (SELECT count(*) FROM public.profiles WHERE created_at >= from_ts AND created_at < to_ts),
        'page_views', (SELECT count(*) FROM public.usage_events WHERE event_type = 'page_view' AND occurred_at >= from_ts AND occurred_at < to_ts),
        'sessions', (SELECT count(DISTINCT session_id) FROM public.usage_events WHERE occurred_at >= from_ts AND occurred_at < to_ts),
        'active_users', (SELECT count(DISTINCT user_id) FROM public.usage_events WHERE user_id IS NOT NULL AND occurred_at >= from_ts AND occurred_at < to_ts)
      )
    ),

    'daily', COALESCE((
      SELECT jsonb_agg(x ORDER BY x->>'day')
      FROM (
        SELECT jsonb_build_object(
          'day', d::date,
          'signups', (SELECT count(*) FROM public.profiles p WHERE p.created_at >= d AND p.created_at < d + interval '1 day'),
          'page_views', (SELECT count(*) FROM public.usage_events e WHERE e.event_type = 'page_view' AND e.occurred_at >= d AND e.occurred_at < d + interval '1 day'),
          'sessions', (SELECT count(DISTINCT e.session_id) FROM public.usage_events e WHERE e.occurred_at >= d AND e.occurred_at < d + interval '1 day'),
          'active_users', (SELECT count(DISTINCT e.user_id) FROM public.usage_events e WHERE e.user_id IS NOT NULL AND e.occurred_at >= d AND e.occurred_at < d + interval '1 day')
        ) AS x
        FROM generate_series(from_ts, to_ts - interval '1 day', interval '1 day') d
      ) s
    ), '[]'::jsonb),

    'roles', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('role', role::text, 'count', c) ORDER BY c DESC)
      FROM (SELECT role, count(DISTINCT user_id) c FROM public.user_roles GROUP BY role) r
    ), '[]'::jsonb),

    'returning', (
      SELECT jsonb_build_object(
        'one_day', count(*) FILTER (WHERE days = 1),
        'two_three', count(*) FILTER (WHERE days BETWEEN 2 AND 3),
        'four_nine', count(*) FILTER (WHERE days BETWEEN 4 AND 9),
        'ten_plus', count(*) FILTER (WHERE days >= 10),
        'returning_users', count(*) FILTER (WHERE days > 1),
        'avg_days', COALESCE(round(avg(days)::numeric, 1), 0)
      )
      FROM (
        SELECT user_id, count(DISTINCT occurred_at::date) AS days
        FROM public.usage_events
        WHERE user_id IS NOT NULL AND occurred_at >= from_ts AND occurred_at < to_ts
        GROUP BY user_id
      ) u
    ),

    'top_pages', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('path', path, 'views', views, 'sessions', sessions) ORDER BY views DESC)
      FROM (
        SELECT path, count(*) AS views, count(DISTINCT session_id) AS sessions
        FROM public.usage_events
        WHERE event_type = 'page_view' AND occurred_at >= from_ts AND occurred_at < to_ts AND path IS NOT NULL
        GROUP BY path
        ORDER BY count(*) DESC
        LIMIT 15
      ) p
    ), '[]'::jsonb),

    'devices', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('device', COALESCE(device, 'unknown'), 'sessions', s) ORDER BY s DESC)
      FROM (
        SELECT device, count(DISTINCT session_id) s
        FROM public.usage_events
        WHERE occurred_at >= from_ts AND occurred_at < to_ts
        GROUP BY device
      ) d
    ), '[]'::jsonb),

    'audience_university', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('label', label, 'count', c) ORDER BY c DESC)
      FROM (
        SELECT COALESCE(u.name, 'Not specified') AS label, count(*) c
        FROM public.student_profiles sp
        LEFT JOIN public.universities u ON u.id = sp.university_id
        GROUP BY 1 ORDER BY 2 DESC LIMIT 15
      ) a
    ), '[]'::jsonb),

    'audience_year', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('label', label, 'count', c) ORDER BY label)
      FROM (
        SELECT COALESCE(year_of_study::text, 'Not specified') AS label, count(*) c
        FROM public.student_profiles GROUP BY 1
      ) a
    ), '[]'::jsonb),

    'audience_province', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('label', label, 'count', c) ORDER BY c DESC)
      FROM (
        SELECT COALESCE(NULLIF(province, ''), 'Not specified') AS label, count(*) c
        FROM public.student_profiles GROUP BY 1 ORDER BY 2 DESC LIMIT 15
      ) a
    ), '[]'::jsonb),

    'audience_type', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('label', label, 'count', c) ORDER BY c DESC)
      FROM (
        SELECT COALESCE(NULLIF(student_type, ''), 'Not specified') AS label, count(*) c
        FROM public.student_profiles GROUP BY 1
      ) a
    ), '[]'::jsonb),

    'apply_funnel', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('event', event_type, 'count', c) ORDER BY c DESC)
      FROM (
        SELECT event_type, count(*) c FROM public.apply_funnel_events
        WHERE created_at >= from_ts AND created_at < to_ts GROUP BY 1
      ) f
    ), '[]'::jsonb),

    'opportunity_funnel', (
      SELECT jsonb_build_object(
        'impressions', count(*) FILTER (WHERE event_type = 'impression'),
        'views', count(*) FILTER (WHERE event_type = 'view'),
        'clicks', count(*) FILTER (WHERE event_type = 'click')
      )
      FROM public.opportunity_events
      WHERE created_at >= from_ts AND created_at < to_ts
    ),

    'opportunity_applications', (
      SELECT count(*) FROM public.opportunity_applications
      WHERE created_at >= from_ts AND created_at < to_ts
    )
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.platform_usage_overview(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_usage_overview(date, date) TO authenticated;