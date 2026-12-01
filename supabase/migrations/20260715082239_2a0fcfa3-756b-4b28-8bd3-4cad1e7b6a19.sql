
UPDATE public.accreditation_scorecard_criteria
SET title = REPLACE(title, 'NSFAS', 'DHET Norms and Standards'),
    description = REPLACE(description, 'NSFAS', 'DHET Norms and Standards')
WHERE title ILIKE '%NSFAS%' OR description ILIKE '%NSFAS%';

UPDATE public.accreditation_requirements
SET title = REPLACE(title, 'NSFAS', 'DHET Norms and Standards'),
    description = REPLACE(description, 'NSFAS', 'DHET Norms and Standards'),
    category = REPLACE(category, 'NSFAS', 'DHET Norms and Standards')
WHERE title ILIKE '%NSFAS%' OR description ILIKE '%NSFAS%' OR category ILIKE '%NSFAS%';

UPDATE public.accreditation_scorecard_sections
SET name = REPLACE(name, 'NSFAS', 'DHET Norms and Standards'),
    description = REPLACE(description, 'NSFAS', 'DHET Norms and Standards')
WHERE name ILIKE '%NSFAS%' OR description ILIKE '%NSFAS%';

UPDATE public.accreditation_applications
SET reference = REPLACE(reference, 'NSFAS', 'DHET')
WHERE reference ILIKE '%NSFAS%';
