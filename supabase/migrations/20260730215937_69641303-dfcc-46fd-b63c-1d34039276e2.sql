CREATE OR REPLACE FUNCTION public.partner_is_verified(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(_user_id, 'super_admin')
    OR NOT EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = _user_id
        AND ur.role IN ('accommodation_provider','funder')
        AND NOT EXISTS (
          SELECT 1 FROM public.partner_verifications pv
          WHERE pv.user_id = _user_id
            AND pv.partner_kind = (CASE WHEN ur.role = 'funder' THEN 'funder' ELSE 'accommodation_provider' END)::public.partner_kind
            AND pv.status = 'approved'
        )
    );
$$;

REVOKE EXECUTE ON FUNCTION public.partner_is_verified(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.partner_is_verified(uuid) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.tg_partner_verification_notify() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tg_partner_verification_stamp() FROM PUBLIC, anon, authenticated;