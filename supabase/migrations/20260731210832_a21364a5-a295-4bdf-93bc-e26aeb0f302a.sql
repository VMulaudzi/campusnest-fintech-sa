ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS default_building_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL;