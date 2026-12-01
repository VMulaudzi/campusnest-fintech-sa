UPDATE public.partner_verifications
SET status = 'approved',
    reviewed_at = now(),
    reviewer_notes = 'Auto-approved for testing',
    updated_at = now()
WHERE status <> 'approved';