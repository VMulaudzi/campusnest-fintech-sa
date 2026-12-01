
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = 'public.allocation_status'::regtype AND enumlabel = 'pending') THEN
    ALTER TYPE public.allocation_status ADD VALUE 'pending' BEFORE 'active';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = 'public.allocation_status'::regtype AND enumlabel = 'waitlisted') THEN
    ALTER TYPE public.allocation_status ADD VALUE 'waitlisted';
  END IF;
END $$;
