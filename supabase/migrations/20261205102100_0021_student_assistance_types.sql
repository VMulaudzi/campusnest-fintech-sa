ALTER TABLE public.student_profiles
  ADD COLUMN IF NOT EXISTS assistance_types text[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN public.student_profiles.assistance_types IS 'Kinds of help the student wants from Nexus (e.g. bursary, internship, job, graduate_programme); matches are produced for each.';