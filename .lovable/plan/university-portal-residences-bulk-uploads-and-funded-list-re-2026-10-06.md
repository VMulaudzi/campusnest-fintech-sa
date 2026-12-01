# University Portal: residences, bulk uploads and funded-list reports

## 1. Fix: residences missing from the University Portal
Cause found: the portal only finds residences through the university's **campuses**. Residences linked directly to an institution (the "serves these universities" link) are ignored, so any institution without campuses set up (STADIO, IIE Midrand, AIIE, Tshwane College, etc.) shows nothing, and some Univen-linked buildings can be missed.

Fix: show a residence if it is on one of the university's campuses **or** directly linked to the university. Apply the same rule everywhere the portal lists buildings (Dashboard, Residences, occupancy, maintenance, leases).

## 2. Bulk upload funding (university)
New "Upload funded list" step in the University Portal Funding tab:
- Download template (Excel/CSV): student number, ID/passport, full name, funder, academic year, funding status (funded / provisional / not funded / cancelled), accommodation allowance, total award.
- Upload, row-by-row preview with plain errors (missing student number, bad ID, duplicate), then Apply.
- Re-uploading the same year updates rows instead of duplicating. Scoped to the staff member's own university.

## 3. Bulk upload residence applications (university)
New "Upload applications" tab:
- Template: student number, ID/passport (+country/expiry for passports), name, email, mobile, residence, room type preference, academic year.
- Residence must be one linked to this university; unknown residences flagged.
- Creates applications against the chosen residence (status "submitted") so providers review/approve as today; existing applications for the same student, residence and year are updated, not duplicated.

## 4. Funded list per residence report
New "Funded list report" tab:
- Filters: academic year, residence (or all), funding status.
- Per residence: totals (students, funded, provisional, not funded, no funding record) and a table of each student — name, student number, ID, room/bed, application/allocation status, funder, funding status, allowance.
- Matches residents/applicants to the funded list by student number, then ID number.
- Export to Excel (one sheet per residence plus a summary) and a print/PDF view.

## Technical notes
- Shared helper `universityAccommodationIds(universityId)` = campus accommodations UNION `accommodation_universities`; used in `universities.$universityId.tsx` and `university-portal-extras.tsx`. Check RLS (`can_manage_university` / university staff policies) also accepts the direct link; extend via migration if not.
- Funding upload writes to existing `funded_list_entries` (add `funding_status`, `funder_name` columns if absent; upsert on university + year + student number).
- Application upload via a scoped SECURITY DEFINER RPC validating the university link and the SA ID / passport rules already enforced on `applications`.
- Report via an RPC `university_funded_residence_report(_university_id, _year)` returning joined rows; Excel built with the existing `xlsx` helpers (`workbook-download.ts`).
