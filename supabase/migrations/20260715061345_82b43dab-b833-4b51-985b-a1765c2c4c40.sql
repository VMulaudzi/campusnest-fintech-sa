REVOKE EXECUTE ON FUNCTION public.compute_accreditation_score(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.tg_recompute_score() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.tg_attach_scorecard_before_insert() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.tg_seed_scores_after_insert() FROM PUBLIC, anon;
