# POPIA privacy page, student consent and secure ID storage

## What you'll get

1. **Upgraded privacy page** (`/privacy-policy`, already exists) rewritten around POPIA's 8 conditions:
   - Who we are, and the Information Officer's name and contact details
   - What student data we collect (ID number, ID copy, study/funding, residence, health or disability only if volunteered)
   - Why we use it and the legal basis for each use
   - Who we share it with (universities, funders like NSFAS/SAFCOL, landlords, banks) and why
   - How long we keep it (e.g. ID copies deleted 12 months after the student leaves or the application closes)
   - Security, cross-border transfers, and breach notification to the Information Regulator
   - Student rights: access, correction, deletion, objection, and how to complain to the Information Regulator
2. **Student consent form** (new page in the Student Portal, shown before first use and whenever the policy changes):
   - Separate tick-boxes: required (process my data to run my housing/funding), share with my university and funder, process my ID document, and optional (marketing/opportunities)
   - Each tick is saved with date, policy version, and device, so you can prove consent
   - "My privacy" page where students can see what they agreed to, withdraw optional consents, and request a copy or deletion of their data
3. **Secure ID document upload** for students:
   - Private storage; only the student, Grow-Link staff who need it, and their own university can open it
   - Files open through short-lived links (about 5 minutes); never public
   - Every view or download is recorded (who, when)
   - Upload blocked until the ID consent box is ticked
   - Only PDF/JPG/PNG up to 10MB accepted
   - Automatic deletion flag when the retention period ends
4. **Admin: privacy requests** page where staff can see access/deletion requests and mark them done, plus the ID access log.

## What I need from you

- Information Officer name, email and phone (POPIA requires this on the page). I'll use placeholders until you send them.
- Note: I can build the page and controls, but a lawyer or compliance person should still review the wording before you rely on it.

## Technical details

- Extend `ConsentType` with `processing`, `share_institution`, `id_document`, `marketing`; bump `CURRENT_CONSENT_VERSION`; add `withdrawn_at` to `user_consents`.
- New private bucket `student-id-documents` (10MB limit); RLS on `storage.objects` keyed on path `{user_id}/...` plus `has_role` staff and `provider_sees_student`-style university scoping.
- New tables `student_id_documents` (metadata, `retain_until`), `id_document_access_log`, `privacy_requests`, each with GRANTs + RLS.
- Signed URLs created by an authenticated server function that writes the access log before returning the link.
- Routes: `/portal/consent`, `/portal/privacy`, `/admin/privacy-requests`; portal guard redirects to consent when current version is missing.
