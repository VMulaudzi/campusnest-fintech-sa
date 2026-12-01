
CREATE POLICY "owner reads scores for own applications" ON public.accreditation_scores
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.accreditation_applications a
          WHERE a.id = accreditation_scores.application_id
            AND public.owns_accommodation(a.accommodation_id))
);

CREATE POLICY "owner reads scorecards for own applications" ON public.accreditation_scorecards
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.accreditation_applications a
          WHERE a.scorecard_id = accreditation_scorecards.id
            AND public.owns_accommodation(a.accommodation_id))
);

CREATE POLICY "owner reads scorecard sections" ON public.accreditation_scorecard_sections
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.accreditation_applications a
          WHERE a.scorecard_id = accreditation_scorecard_sections.scorecard_id
            AND public.owns_accommodation(a.accommodation_id))
);

CREATE POLICY "owner reads scorecard criteria" ON public.accreditation_scorecard_criteria
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.accreditation_scorecard_sections s
          JOIN public.accreditation_applications a ON a.scorecard_id = s.scorecard_id
          WHERE s.id = accreditation_scorecard_criteria.section_id
            AND public.owns_accommodation(a.accommodation_id))
);

GRANT SELECT ON public.accreditation_scores, public.accreditation_scorecards,
  public.accreditation_scorecard_sections, public.accreditation_scorecard_criteria TO authenticated;

UPDATE public.accommodations
SET owner_user_id = '9d313aca-180c-45de-ae9f-67f7ba5a1e16',
    owner_company = 'Tar Capital (Pty) Ltd'
WHERE id IN ('c65f0691-7595-424d-acae-fe3db639bd81','efc3cf58-41bc-4f34-b721-664f8a0944a2');

UPDATE public.profiles SET organization_name = 'Tar Capital (Pty) Ltd'
WHERE id = '9d313aca-180c-45de-ae9f-67f7ba5a1e16';
