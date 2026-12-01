ALTER TABLE public.coach_messages
  ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'career';

ALTER TABLE public.coach_messages
  ADD CONSTRAINT coach_messages_mode_check CHECK (mode IN ('career','academic'));