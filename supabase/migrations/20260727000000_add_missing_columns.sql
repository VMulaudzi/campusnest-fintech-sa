-- Add missing columns to profiles table used by handle_new_user trigger
ALTER TABLE public.profiles 
ADD COLUMN IF NOT EXISTS organization_name TEXT,
ADD COLUMN IF NOT EXISTS role_requested TEXT;

-- Add missing address column to campuses table used by admin UI
ALTER TABLE public.campuses 
ADD COLUMN IF NOT EXISTS address TEXT;
