CREATE OR REPLACE FUNCTION public.tg_campus_issue_route()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _members uuid[]; _team text;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.team_id IS NULL THEN
    NEW.team_id := public.campus_route_team(NEW.university_id, NEW.facility_id, NEW.zone_type, NEW.trade, NEW.item_code);
  END IF;
  IF NEW.team_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.team_id IS DISTINCT FROM OLD.team_id) THEN
    SELECT member_ids, name INTO _members, _team FROM public.campus_maintenance_teams WHERE id = NEW.team_id;
    IF NEW.assigned_to IS NULL OR TG_OP = 'UPDATE' THEN NEW.assigned_to := _team; END IF;
    PERFORM public._notify_users(_members, 'maintenance', 'campus_issue_assigned',
      'Campus maintenance: ' || NEW.title,
      'New ' || NEW.priority || ' priority request routed to ' || _team || '.',
      '/campus-repairs', jsonb_build_object('campus_issue_id', NEW.id));
  END IF;
  RETURN NEW;
END $function$;