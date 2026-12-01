CREATE OR REPLACE FUNCTION public.transport_delivery_history(_accommodation_id uuid)
RETURNS TABLE(notification_id uuid, schedule_id uuid, sent_at timestamptz, title text, body text, recipient_name text, recipient_email text, recipient_role text, read_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (is_portfolio_admin() OR owns_accommodation(_accommodation_id)
     OR can_view_building(_accommodation_id) OR staff_sees_accommodation(_accommodation_id)) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  RETURN QUERY
  SELECT n.id, (n.metadata->>'schedule_id')::uuid, n.created_at, n.title, n.body,
    coalesce(rr.full_name, nullif(trim(coalesce(s.first_name,'')||' '||coalesce(s.last_name,'')),''), s.email, 'Unknown'),
    coalesce(rr.email, s.email),
    CASE WHEN rr.id IS NOT NULL THEN 'Student rep' ELSE 'Resident' END,
    n.read_at
  FROM notifications n
  LEFT JOIN LATERAL (SELECT * FROM residence_reps r WHERE r.user_id = n.user_id AND r.accommodation_id = _accommodation_id LIMIT 1) rr ON true
  LEFT JOIN LATERAL (SELECT * FROM students st WHERE st.user_id = n.user_id LIMIT 1) s ON true
  WHERE n.event_type = 'transport_schedule' AND n.metadata->>'accommodation_id' = _accommodation_id::text
  ORDER BY n.created_at DESC
  LIMIT 1000;
END $$;
REVOKE ALL ON FUNCTION public.transport_delivery_history(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transport_delivery_history(uuid) TO authenticated, service_role;