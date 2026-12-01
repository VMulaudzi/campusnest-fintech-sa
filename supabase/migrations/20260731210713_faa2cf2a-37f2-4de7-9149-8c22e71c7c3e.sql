UPDATE public.accommodations a
SET owner_user_id = u.id
FROM auth.users u
WHERE a.owner_user_id IS NULL
  AND a.contact_email IS NOT NULL
  AND lower(u.email) = lower(a.contact_email);