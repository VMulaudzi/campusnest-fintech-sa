ALTER TABLE public.access_audit_log DROP CONSTRAINT IF EXISTS access_audit_log_event_type_check;
ALTER TABLE public.access_audit_log ADD CONSTRAINT access_audit_log_event_type_check
  CHECK (event_type = ANY (ARRAY['denied_view','denied_write','role_granted','role_revoked','photo_viewed','photo_denied']));

CREATE INDEX IF NOT EXISTS access_audit_log_module_idx ON public.access_audit_log (module);

CREATE OR REPLACE FUNCTION public.log_residence_photo_access(
  _accommodation_id uuid,
  _photo_count integer,
  _granted boolean,
  _path text DEFAULT NULL,
  _reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
BEGIN
  SELECT name INTO v_name FROM public.accommodations WHERE id = _accommodation_id;

  INSERT INTO public.access_audit_log (
    event_type, actor_user_id, actor_email, module, path, details
  ) VALUES (
    CASE WHEN _granted THEN 'photo_viewed' ELSE 'photo_denied' END,
    auth.uid(),
    public._actor_email(),
    'residence_photos',
    _path,
    jsonb_build_object(
      'accommodation_id', _accommodation_id,
      'accommodation_name', v_name,
      'photo_count', coalesce(_photo_count, 0),
      'reason', _reason
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.log_residence_photo_access(uuid, integer, boolean, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_residence_photo_access(uuid, integer, boolean, text, text) TO anon, authenticated;