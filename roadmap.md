# Roadmap — Student Concierge (AI)

## UMP PowerPoint — ecosystem slide
- [x] Remove "Grow-Link" words from the ecosystem logos, keep only the G; polish design
- [x] Add Thrive to the ecosystem slide
- [x] Rebuild deck as a clean PowerPoint file (v9), remove G from sub-brand names, add "Why we built Grow-Link" slide
- [x] Add renders to slides 2, 3, 4, 12 and 13 (v10)

## Nexus — Alumni management
- [x] Alumni records: university bulk upload + student "I've graduated" switch; auto-link by verified email
- [x] University Alumni tab: outcomes dashboard, directory with full details, add/edit, CSV upload/export, invite links
- [x] Mentorship: alumni opt in; students request a mentor; mentor accepts/declines
- [x] Events & news: university publishes; linked alumni notified in-app
- [x] Alumni post jobs for students; university approves before they go live
- [x] Alumni page in student portal: job status, mentor settings, events, post a job

## Current monitoring fixes
- [x] Residence dashboard: compliance, document checklist, service coverage and other panels scoped to the opened building; team and email-linked landlord uploads included (signed-in check done, finding closed).
- [x] Create landlord login for Mulamuleli Residence (mulamulelires@gmail.com).
- [x] Restore WhatsApp delivery to residence inbox and human handoff; 13 regression tests passed (live Twilio delivery not exercised).
- [x] Restore same-residence fellow-rep section using existing RLS; no fellow-report close actions. Signed-in rep UI check remains blocked: the available owner session redirects to /auth from the student portal.
- [x] Landlord payout gate for funded (monthly / full-year plan) and self-paying rent payments: verified bank, landlord verification, documents, accreditation; finance sees held reasons, landlord sees a "Getting paid" checklist.
- [x] Landlord ramuntshirmz@gmail.com created and linked to SAMVUNI Student Res (address, campus, rooms still to be added).

## Campus maintenance (institutional buildings)
- [x] Recurring inspection schedules for areas and equipment, reminders, overdue tracking
- [x] Reports: open/overdue issues, repair times, costs by building and area
- [x] Assign requests to university teams by building, area and issue type

## Demo university & role-separated portals
- [x] Replace UMP in the demo with a fictitious university (Ubuntu Valley University; old demo login emails kept)
- [x] Separate portals by role across the platform: housing officials see housing, finance sees finance, funders see funders, facilities/maintenance staff and service providers see no housing data

## Student Housing reporting & demo logins (Nov 2026)
- [x] Download the private vs university-owned occupancy comparison as a PDF report
- [x] Staff repair reporting: any university staff member reports staff-accommodation, office and wider-campus issues to Campus Maintenance and follows their own reports
- [x] Maintenance staff (technicians) close items allocated to their team; closing notifies the person who reported it and the facilities manager
- [x] Demo logins for housing, facility management, staff, finance, student and other users (funder, alumni office, partner, employer, residence manager) + run sheet
- [ ] Repairs dashboard: open jobs, completion times and overdue work by residence, private vs university-owned
- [ ] Repairs dashboard: campus buildings (offices, lecture halls, staff accommodation) view for leaders with both Student Housing and Facilities access
- [ ] Repair analytics: request/completion trends and current technician/provider/team assignments

## Phase 1: AI Housing Officer (voice) — IN PROGRESS
- Live two-way voice on student portal (openai/gpt-live-1 via Lovable AI Gateway)
- Languages: English, Tshivenda, isiZulu, Sesotho
- Answers from real data: maintenance jobs, balances, deadlines
- Can log a maintenance issue by voice (with photo follow-up)
- Threaded conversations, saved in database
- Opens with a greeting; client delegation for backend tasks

## Phase 2: WhatsApp concierge — BUILT (needs live WhatsApp test)
- Report issues, check balances, sign leases, deadline reminders over WhatsApp
- Understand photos, voice notes, documents in chat (Twilio infra exists)

## Phase 3: Dropout-risk early warning
- Signals: maintenance complaints + marks & attendance (manual upload/integration)
- Flags at-risk students to funders and university staff weeks ahead
- Generated support plan per student

## Nexus — broaden fields + LinkedIn
- [x] 26 career fields (professions, public service, health, technical & vocational/TVET, creative) across admin form, AI collector, matching, filters and profile picker
- [x] New opportunity types: apprenticeship, skills programme, work placement, part-time, fellowship, volunteering
- [x] LinkedIn profile builder at /portal/nexus/linkedin (setup steps, AI drafts, save link)

## Building finances
- [x] More income/expense categories (gas, fuel, student transport, WiFi, plumbing, electrical, carpentry, painting, tiling), Other creates a reusable item, invoice photo on every entry
- [x] Nexus: students tick several help categories (bursaries, internships, graduate programmes, jobs, learnerships, apprenticeships); matches scored and listed per category
- [x] Nexus Apply opens the listing's own page (Takealot etc.); 225 listings repaired; job-board adverts that can't be matched show "Find it on careers24.com"

- [x] UMP deck v13: fix text overlap on mobile/desktop and make it open reliably in Microsoft PowerPoint (keep renders and style)
- [x] Alumni office: university posts its own opportunities; partner logins post opportunities that the university approves
- [x] UMP deck v14: fix any remaining overlap/cropping, readable on mobile and desktop

## Cleaning services
- [x] Cleaning schedule for shared areas and grounds (landlord's own cleaners)
- [x] Cleaners record each clean with checklist and photos
- [x] Cleaners note untidy rooms; student gets a tidy-up message
- [x] Students see schedule, rate a clean, report a missed clean

## Housing officials meeting (Nov 2026)
- [x] Housing office presentation (PPTX + PDF, 15–20 min) with recommended meeting flow and strategy
  - Follow the invitation's six topics: accreditation, operational oversight, student support, maintenance, compliance monitoring, transparent reporting (university, providers, funders)
- [x] Video for housing officials about Grow-Link (26 s launch film)
- [x] Full film (50 s): accreditation (incl. university accreditation), student allocation, logging issues, resolutions, reports to universities
  - [x] University accreditation scene added; full film delivered for download

## Safety + feature walkthrough video (Nov 2026)
- [x] Complete film for universities: housing film + residence features film joined, one ending (~1 min 40 s)
- [x] Emergency security alert button for students (alerts residence team + Grow-Link staff; acknowledge/resolve; security desk number)
- [x] Separate video mixing filmed scenes and real app screens: accreditor on tablet, residence picture, student moving in, asset allocation, reporting an issue on phone, WiFi test, emergency button
  - Delivered 14 Nov: 54 s film; fixed residence page crash, student report form defaults, blank accreditation checklist for non-admins

## Full video + presentation update (14 Nov)
- [x] Add Pay, Thrive and Nexus scenes (presenter + real screens) to the complete film for universities
- [x] Add Pay, Thrive and Nexus slides to the housing officials presentation
- [x] Emergency alert scene: use Andy's uploaded image and show security companies responding

## U-Alert security company alerts (14 Nov)
- [ ] Register security companies (with control-room logins) and let each residence pick its company
- [ ] Emergency alert goes securely to the chosen company; company accepts (responder + ETA), marks arrival, closes with a note
- [ ] Student and residence team see exactly who was alerted and how the company responded (timeline)
- [ ] Video + presentation: describe U-Alert only as the app actually works; show the real response screens

## Housing officials deck fixes (15 Nov)
- [x] Fix overlap/cropping in Grow-Link-Housing-Officials deck (slide 11 title wraps into cards, stretched photos) and enlarge small text → save as v3

## UMP Housing & Finance demo (15 Nov)
- [x] Demo set-up for University of Mpumalanga Housing and Finance: load accommodation, run accreditation, allocate students, load Pay, Nexus and Thrive

## Accreditation fixes (16 Nov)
- [x] CoC and Fire Certificate moved to Building Compliance; CoC, COO and Fire Certificate mandatory (no more "0 / 0")
- [x] Evidence upload per checklist item: take a photo with the camera or upload a document/photo
- [x] Annual accreditation trend per residence (score by year, up or down)
- [x] University portal: overall accreditation trends report

## Accreditation checklist: standard + university additions (16 Nov)
- [x] One standard checklist for every university (COO, CoC, Fire Certificate always mandatory), with university-specific items added on top
- [x] Remove repeated "Occupancy certificate" (Structural) and "Fire safety certificate" (Safety) so each certificate appears once

## Accreditation — structural & planning certificates
- [x] Approved Building Plans, Zoning Certificate, Structural Integrity Certificate and Roof Loading Certificate (Professional Engineer) mandatory and locked on every checklist and scorecard

## Photo stamps & residence geolocation (16 Nov)
- [x] Every photo taken with the in-app camera only, stamped with location, date, time, device and Photo ID
- [x] Residence GPS pin taken on site; accreditation submit blocked until pinned
- [x] "Check a Photo ID" page
- [ ] On-site pins for every residence (needs someone at each residence: Mulamuleli, Preferred Student Housing, SAMVUNI have none; Fulo 45P, Fulo 885P, Lwendo 153, Lowveld only have address estimates)

## Accreditation reports & Wi-Fi (16 Nov)
- [x] Results dashboard + reports: Accredited / Conditionally accredited / Rejected, filters, common items not met (admin + university portal)
- [x] Wi-Fi coverage: speed-test results from 4 points, calculated pass/fail

## Transparency film (16 Nov)
- [x] Rework the universities film into a collaboration story: students raise issues, providers resolve them, universities monitor and enforce — win-win, progressive, open
- [x] All films kept in the app: transparency film (voiced) leads on /demo and the home page, universities / full story / original tour / Nexus & Thrive films stay below

## UMP demo issues data & insights (16 Nov)
- [x] Demo issues (resolved + outstanding), bus schedules, Wi-Fi tests for Lowveld + 3 [Demo] residences
- [x] Residence photos on student home and landlord occupancy cards
- [x] University portal "Issues & trends" tab: per-residence issues, overdue, days to fix, Wi-Fi, trend chart, reports issued
- [x] Transparency film scene plan approved

## Housing officials presentation (16 Nov)
- [x] Housing command centre on the portal dashboard: headline figures, decisions needed, residence scorecard, accreditation + issue + Wi-Fi trends
- [x] Click a residence anywhere on the dashboard to see all its issues
- [x] Transparency film made (grow_link_transparency_film.mp4)
- [x] Full accreditation breakdown (every item incl. NSFAS ratios, safety & security, rooms, Wi-Fi) per residence on the university portal

## Portal fixes & film voice (16 Nov)
- [x] University portal "Accommodations" page showed no residences for housing staff — now lists residences serving their university, correct status, residence page opens
- [x] Voice narration added to the transparency film (grow_link_transparency_film_v2.mp4 + matching captions)
- [x] Transparency film published into the app: plays on /demo and the home page with cover picture and English captions; the two closing lines dropped from the caption file because they are printed into the film's ending

## Accreditation — score card fed by checklist (16 Nov)
- [x] Score card calculated only from the Checklist (no manual scoring); same areas and items
- [x] Update score card PDF/CSV, university report dialog, results report, remediation and scoring settings page
- [x] Keep UMP demo outcomes (Lowveld accredited, Riverside/KaNyamazane conditional, Sunrise rejected)

## Presentation review (16 Nov)
- [x] Review presentation on desktop + mobile: film links, captions, housing dashboard; fixes made (live site needs publishing to show them)

## Accreditation scoring + funded payments check (16 Nov)
- [x] Review how real residences with missing mandatory certificates are scored (accredited but score card Reject) — flagged on detail page, reports and housing dashboard; Roof Loading added to older checklists
- [x] Checklist clearly explains the evidence needed for each item before approval
- [x] End-to-end test: funded monthly release and full-year plan — escrow holds, landlord gate, finance two-person release (fixed: student one-time code, database shortcuts, student release notice)

## Accreditation decision reasons (16 Nov)
- [x] Reject and Conditional decisions list the score card items behind them (Approval tab + university approvals)

## Housing officials deck + accreditation follow-ups (16 Nov)
- [x] Revised 7-slide PowerPoint (intro, Live overview + main video, housing login, transparency video, student login, landlord login, conclusion)
- [x] Previously accredited residences: warning only, no one-click reject
- [x] Fix remaining low-priority security note and verify access rules

## Student Housing (private + university-owned)
- [x] Rename Housing to Student Housing across portals and menus
- [x] Private vs university-owned residences in one portal: filter on every Student Housing tab, side-by-side comparison, landlord = university Student Housing unit (landlord tools open for them)
- [x] Staff accommodation under University (Campus) Maintenance
- [x] Tagline "One campus. Connected." across the app

## Login & admin access fixes (26 Nov)
- [x] /admin opens the signed-in user's role-specific first screen instead of a blank shell
- [x] Andy's Apple sign-in accounts linked to Super Admin access
- [x] One-tap fictional demo logins for Student Housing, Finance, Landlord and Student on both sign-in pages
- [x] Mobile browser checks passed for Super Admin, Housing, Finance, Landlord and Student destinations
