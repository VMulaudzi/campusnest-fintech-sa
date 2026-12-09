ALTER TABLE public.internet_speed_tests
  ADD COLUMN IF NOT EXISTS satisfaction text
  CHECK (satisfaction IN ('excellent', 'good', 'poor'));

COMMENT ON COLUMN public.internet_speed_tests.satisfaction IS 'Tester-chosen verdict: excellent, good or poor. Separate from the automatic speed rating.';