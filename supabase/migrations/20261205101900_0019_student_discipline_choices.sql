ALTER TABLE public.student_profiles
  ADD COLUMN IF NOT EXISTS discipline_choices text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.student_profiles
  ADD CONSTRAINT student_profiles_discipline_choices_max
  CHECK (coalesce(array_length(discipline_choices, 1), 0) <= 5);
COMMENT ON COLUMN public.student_profiles.discipline_choices IS 'Ranked career field ids: index 0 = 1st choice.';