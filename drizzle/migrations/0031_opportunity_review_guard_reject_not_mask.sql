CREATE OR REPLACE FUNCTION public.guard_partner_opportunity_review()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _platform boolean;
  _office boolean := false;
BEGIN
  _platform := _uid IS NULL
    OR public.has_role(_uid, 'super_admin'::public.app_role)
    OR public.has_role(_uid, 'finance_officer'::public.app_role);

  IF NOT _platform THEN
    -- Only the institution's own alumni office may label a post as a university post.
    IF NEW.university_id IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.university_id IS DISTINCT FROM OLD.university_id)
       AND NOT public.can_manage_alumni(NEW.university_id) THEN
      RAISE EXCEPTION 'Only that university''s alumni office can post on its behalf' USING ERRCODE = '42501';
    END IF;

    IF NEW.alumni_partner_id IS NOT NULL THEN
      _office := public.can_manage_alumni(public.alumni_partner_university(NEW.alumni_partner_id));
      -- Only the partner's own logins or its university office may attach a partner.
      IF (TG_OP = 'INSERT' OR NEW.alumni_partner_id IS DISTINCT FROM OLD.alumni_partner_id)
         AND NOT (_office OR public.is_alumni_partner_member(NEW.alumni_partner_id)) THEN
        RAISE EXCEPTION 'You cannot post on behalf of this partner' USING ERRCODE = '42501';
      END IF;
    END IF;
    IF NEW.university_id IS NOT NULL AND public.can_manage_alumni(NEW.university_id) THEN
      _office := true;
    END IF;

    -- Approval decisions belong to the reviewing office only.
    IF NOT _office THEN
      IF NEW.alumni_partner_id IS NOT NULL THEN
        IF NEW.review_status IS DISTINCT FROM 'pending' AND (TG_OP = 'INSERT' OR NEW.review_status IS DISTINCT FROM OLD.review_status) THEN
          RAISE EXCEPTION 'Only the alumni office can approve or reject posts' USING ERRCODE = '42501';
        END IF;
        IF TG_OP = 'INSERT' THEN
          NEW.review_note := NULL;
        ELSE
          NEW.review_note := OLD.review_note;
          IF NEW.posted_by IS DISTINCT FROM OLD.posted_by THEN
            RAISE EXCEPTION 'The poster of a partner post cannot be changed' USING ERRCODE = '42501';
          END IF;
        END IF;
      ELSE
        -- Posts outside the partner flow carry no review state.
        IF TG_OP = 'INSERT' THEN
          NEW.review_status := NULL;
          NEW.review_note := NULL;
        ELSIF NEW.review_status IS DISTINCT FROM OLD.review_status OR NEW.review_note IS DISTINCT FROM OLD.review_note THEN
          RAISE EXCEPTION 'Only the alumni office can approve or reject posts' USING ERRCODE = '42501';
        END IF;
      END IF;
    END IF;
  END IF;

  IF NEW.review_status IN ('pending', 'rejected') THEN
    NEW.is_active := false;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.review_status IS DISTINCT FROM OLD.review_status THEN
      IF NEW.review_status IN ('approved', 'rejected') THEN
        NEW.reviewed_by := _uid;
        NEW.reviewed_at := now();
      ELSE
        NEW.reviewed_by := NULL;
        NEW.reviewed_at := NULL;
      END IF;
    ELSE
      NEW.reviewed_by := OLD.reviewed_by;
      NEW.reviewed_at := OLD.reviewed_at;
    END IF;
  ELSE
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
  END IF;
  RETURN NEW;
END;
$function$;