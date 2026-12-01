ALTER TABLE public.campus_inspection_schedules DROP CONSTRAINT IF EXISTS campus_inspection_institutional_zone;
ALTER TABLE public.campus_inspection_schedules ADD CONSTRAINT campus_inspection_institutional_zone
  CHECK (zone_type IN ('office','admin_block','lecture_hall','library','laboratory','ablution','passage','parking','garden','dining','sports','staff_accommodation'));