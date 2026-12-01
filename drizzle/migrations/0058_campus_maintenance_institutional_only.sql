ALTER TABLE public.campus_facilities ALTER COLUMN facility_type SET DEFAULT 'office';
ALTER TABLE public.campus_facilities ADD CONSTRAINT campus_facilities_institutional_type
  CHECK (facility_type IN ('office','admin_block','lecture_hall','library','laboratory','ablution','passage','parking','garden','dining','sports'));
ALTER TABLE public.campus_maintenance_issues ADD CONSTRAINT campus_issues_institutional_zone
  CHECK (zone_type IN ('office','admin_block','lecture_hall','library','laboratory','ablution','passage','parking','garden','dining','sports'));