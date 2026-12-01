ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS funding_source text NOT NULL DEFAULT 'application';

ALTER TABLE public.applications
  DROP CONSTRAINT IF EXISTS applications_funding_source_check;

ALTER TABLE public.applications
  ADD CONSTRAINT applications_funding_source_check
  CHECK (funding_source IN ('application', 'bulk_upload'));

UPDATE public.applications
SET funding_source = 'bulk_upload'
WHERE notes ILIKE '%bulk upload%' OR notes ILIKE '%bulk import%';