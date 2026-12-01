# UMP demo: live issues data, photo fix, housing-official insights, then the transparency film

## 1. Demo data (UMP residences: Lowveld + the three [Demo] residences)
All four currently have no issues, bus times or Wi-Fi results. Add, clearly as demo data:
- **Student-reported issues** (~30 across residences, last 90 days): plumbing, hot water, electrical, Wi-Fi, doors, cleaning. Mix of statuses: open, assigned, in progress, awaiting parts, completed (with Close Issue reasons and resolution times), plus a few raised by student reps. Nomsa Khumalo (ump.student) gets her own reports at Lowveld, one resolved and one outstanding.
- Worse records for Sunrise (many overdue/urgent open), middling for KaNyamazane/Riverside, good for Lowveld, so trends tell a story.
- **Bus schedules**: weekday/weekend runs from each residence to Mbombela campus.
- **Wi-Fi speed tests**: several weeks of student/staff tests per residence (Lowveld steady above 10 Mbps, Riverside dipping, Sunrise below target) so speed alerts show.

## 2. Photos not showing for students and landlords
Photos live in private storage and only display where the app requests signed links. The student residence screens and the landlord building photos appear not to do this (confirm first), so they show broken images. Fix them to use the same shared photo loader the university portal uses.

## 3. Housing officials: issues, trends and reports per residence
On the university portal, add a per-residence issues view:
- Table per residence: open, overdue, resolved, average days to fix, Wi-Fi average vs 10 Mbps, accreditation result.
- Monthly trend chart (raised vs resolved) with residence filter.
- Click a residence to see its issue list (status, category, age, photos, close reason).
- "Reports issued" list per residence (accreditation and PDF reports generated) with download.

## 4. Finish the transparency film (after 1-3, so screens show real data)
- Short scene plan for your approval first: one issue followed from student report (stamped photo) to provider fix with close reason, to university monitoring and accreditation impact; win-win collaboration opening and close.
- Fresh screen recordings from the populated portals; reuse earlier generated scenes; only show what's built (no security-company alerts).
- Replace the film on Watch demo and home pages, update captions.

## Technical notes
- Seed via a service-role script in scripts/ (same pattern as ump-demo-residences.ts); maintenance_requests, transport_schedules, internet_speed_tests.
- Photo fix: use useSignedPhotos/ResidenceThumb in living.residences.*, student portal residence cards, provider-building-photos.
- New component for the university portal per-residence issues/trends, RLS-scoped to the university's residences.
- Film via animate_video subagent; needs credits.
