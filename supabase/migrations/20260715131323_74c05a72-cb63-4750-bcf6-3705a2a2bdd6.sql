
-- Enums
DO $$ BEGIN
  CREATE TYPE public.maintenance_category AS ENUM (
    'electrical','plumbing','hot_water','cleaning','waste',
    'doors_windows','appliances','carpentry','security','other'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.maintenance_reporter_role AS ENUM ('student','house_rep','staff');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.maintenance_area_type AS ENUM ('room','common_area');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Columns
ALTER TABLE public.maintenance_requests
  ADD COLUMN IF NOT EXISTS category public.maintenance_category NOT NULL DEFAULT 'other',
  ADD COLUMN IF NOT EXISTS area_type public.maintenance_area_type NOT NULL DEFAULT 'room',
  ADD COLUMN IF NOT EXISTS common_area text,
  ADD COLUMN IF NOT EXISTS reporter_role public.maintenance_reporter_role NOT NULL DEFAULT 'student',
  ADD COLUMN IF NOT EXISTS reporter_name text,
  ADD COLUMN IF NOT EXISTS reporter_contact text;

-- Allow house reps / staff (any signed-in user) to create requests scoped to an accommodation.
-- Students already covered by "students create own maintenance".
DROP POLICY IF EXISTS "reps and staff create maintenance" ON public.maintenance_requests;
CREATE POLICY "reps and staff create maintenance"
  ON public.maintenance_requests FOR INSERT TO authenticated
  WITH CHECK (
    status = 'open'
    AND reporter_role IN ('house_rep','staff')
    AND accommodation_id IS NOT NULL
    AND reporter_name IS NOT NULL
  );

-- Let reps/staff see requests they filed (matched by auth user's email)
DROP POLICY IF EXISTS "reps and staff view own reported maintenance" ON public.maintenance_requests;
CREATE POLICY "reps and staff view own reported maintenance"
  ON public.maintenance_requests FOR SELECT TO authenticated
  USING (
    reporter_role IN ('house_rep','staff')
    AND reporter_contact IS NOT NULL
    AND lower(reporter_contact) = lower((SELECT email FROM auth.users WHERE id = auth.uid()))
  );
