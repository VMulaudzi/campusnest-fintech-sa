INSERT INTO storage.buckets (id, name, public)
VALUES
  ('accommodation-photos', 'accommodation-photos', false),
  ('accreditation-documents', 'accreditation-documents', false),
  ('application-documents', 'application-documents', false),
  ('cleaning-photos', 'cleaning-photos', false),
  ('finance-invoices', 'finance-invoices', false),
  ('job-documents', 'job-documents', false),
  ('lease-documents', 'lease-documents', false),
  ('maintenance-photos', 'maintenance-photos', false),
  ('partner-verification-docs', 'partner-verification-docs', false),
  ('speedtest-screenshots', 'speedtest-screenshots', false),
  ('student-id-documents', 'student-id-documents', false),
  ('student-cvs', 'student-cvs', false),
  ('student-signed-leases', 'student-signed-leases', false),
  ('thrive-evidence', 'thrive-evidence', false),
  ('university-agreements', 'university-agreements', false),
  ('verification-photos', 'verification-photos', false)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name, public = false;

-- Insert without a standard_code, then assign it so the certificate lock trigger
-- can distinguish migration-managed rows from user-created checklist entries.
DO $$
DECLARE
  standard record;
  requirement_id uuid;
BEGIN
  FOR standard IN
    SELECT * FROM (VALUES
      ('PLANS',  'BLD-PLAN',    'Approved Building Plans', 'Plans approved by the local municipality.', ARRAY['BLD-PLAN']::text[], 10),
      ('ZONING', 'ZONE-CERT',   'Zoning Certificate', 'Municipal zoning or special consent for student housing.', ARRAY['ZONE-CERT', 'STR-02']::text[], 20),
      ('COO',    'OCC-CERT',    'Certificate of Occupancy (COO)', 'Certificate of Occupancy issued by municipal building control.', ARRAY['OCC-CERT', 'STR-03']::text[], 30),
      ('COC',    'ELEC-COC',    'Electrical Certificate of Compliance (CoC)', 'Valid electrical Certificate of Compliance.', ARRAY['ELEC-COC']::text[], 40),
      ('FIRE',   'FIRE-CERT',   'Fire Certificate (SANS)', 'Current fire certificate meeting applicable SANS standards.', ARRAY['FIRE-CERT', 'SAF-01']::text[], 50),
      ('STRUCT', 'STRUCT-CERT', 'Structural Integrity Certificate (Professional Engineer)', 'Structural Integrity Certificate signed by a registered Professional Engineer.', ARRAY['STRUCT-CERT', 'STR-01']::text[], 60),
      ('ROOF',   'ROOF-CERT',   'Roof Loading Certificate (Professional Engineer)', 'Roof Loading Certificate signed by a registered Professional Engineer.', ARRAY['ROOF-CERT']::text[], 70)
    ) AS certificates(standard_code, code, title, description, aliases, sort_order)
  LOOP
    requirement_id := NULL;

    SELECT r.id INTO requirement_id
    FROM public.accreditation_requirements AS r
    WHERE r.standard_code = standard.standard_code
       OR (r.standard_code IS NULL AND r.code = ANY(standard.aliases))
    ORDER BY CASE WHEN r.standard_code = standard.standard_code THEN 0 ELSE 1 END,
             array_position(standard.aliases, r.code)
    LIMIT 1;

    IF requirement_id IS NULL THEN
      INSERT INTO public.accreditation_requirements
        (category, code, title, description, requires_document, is_mandatory, active, sort_order)
      VALUES
        ('Building Compliance', standard.code, standard.title, standard.description, true, false, true, standard.sort_order)
      RETURNING id INTO requirement_id;
    END IF;

    UPDATE public.accreditation_requirements
    SET category = 'Building Compliance',
        title = standard.title,
        description = standard.description,
        requires_document = true,
        is_mandatory = true,
        active = true,
        university_id = NULL,
        standard_code = standard.standard_code
    WHERE id = requirement_id;
  END LOOP;
END $$;

INSERT INTO public.accreditation_checklist_items (application_id, requirement_id)
SELECT a.id, r.id
FROM public.accreditation_applications AS a
CROSS JOIN public.accreditation_requirements AS r
WHERE r.active AND r.university_id IS NULL AND r.standard_code IS NOT NULL
ON CONFLICT (application_id, requirement_id) DO NOTHING;
