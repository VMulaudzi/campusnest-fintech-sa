
CREATE TABLE public.notification_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, event_type)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.notification_preferences TO authenticated;
GRANT ALL ON public.notification_preferences TO service_role;

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own notification preferences"
  ON public.notification_preferences FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TRIGGER tg_notif_pref_updated_at
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- Update notify function to respect preferences (default = enabled if no row)
CREATE OR REPLACE FUNCTION public._notify_users(_user_ids uuid[], _category text, _event_type text, _title text, _body text, _link text, _metadata jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.notifications (user_id, category, event_type, title, body, link, metadata)
  SELECT uid, _category, _event_type, _title, _body, _link, COALESCE(_metadata, '{}'::jsonb)
  FROM unnest(_user_ids) AS uid
  WHERE uid IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.notification_preferences p
      WHERE p.user_id = uid AND p.event_type = _event_type AND p.enabled = false
    );
END $function$;
