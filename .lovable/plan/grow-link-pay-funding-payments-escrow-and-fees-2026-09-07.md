# Grow-Link Pay — funding, payments, escrow and fees

This is a large specification. Grow-Link Pay already has wallets, allocations, escrow accounts, merchants, payout approvals and a release engine. The plan below adds the missing pieces in four phases so each one is usable on its own, rather than one long build with nothing to see until the end.

Actual money movement (bank settlement) stays simulated until a banking or payment-services partner is connected — every instruction is created, approved, reserved and reconciled, but the final transfer is marked as sent to the partner. Everything else in the specification is real.

## Phase 1 — Monthly batches, uploads and university approval

- Monthly allocation batches with the full status flow: Draft, Changes Uploaded, Validated, Awaiting University Approval, University Approved, Funding Loaded, Awaiting Student Release, Payment Processing, Paid, Reconciled, plus Rejected, Partially Approved, Suspended, Failed, Reversed, Expired and Under Review.
- Initial register upload (individual or bulk) establishing student, funder, university, category, amount, period, recurrence and beneficiary.
- Automatic carry-forward of recurring allocations each month; the university uploads only changes (add, amend, suspend, reinstate, terminate).
- Full validation on every column in the specification, duplicate blocking on funder + student + category + period + sponsor reference, and a downloadable validation-error report with row number, reason and correction.
- University Approver screen: review the whole batch with additions, removals, amendments and exceptions; approve or reject with a reason. Nothing reaches a student before approval, and nobody may approve a batch they prepared.

## Phase 2 — Funder escrow accounts and the fee engine

- Escrow account records per funder, splittable by programme, university, academic year or campus, with status (Pending Verification, Active, Suspended, Closed, Under Review), currency, authorised users, deposits and full balance controls (opening, deposits, reserved, available, in process, settled, fees, reversals, closing).
- Onboarding workflow: administrator submits, Super Admin reviews, partner verification recorded, account linked and activated. Closure blocked while there are unreconciled payments, pending allocations or a non-zero balance.
- No allocation or payment may draw from anything other than the linked account, and never beyond its available balance.
- Fee engine: percentage, fixed, none or waived; applied globally or per funder, university, programme, category, merchant or individual payment; effective dates, minimum and maximum thresholds, VAT treatment, fee payer (funder, merchant, student or shared).
- Three treatments: deducted from the recipient, added to the funder's cost, or waived. Changes apply only to new instructions from their effective date and never touch settled transactions. Every change records the old rule, new rule, user, timestamp, reason and approval.

## Phase 3 — Student release, bank verification and disbursement

- Student bank account verification, with a change forcing reverification and a temporary hold.
- Category rules enforced: accommodation only to the linked approved provider for that property and period and never to a personal account; living and transport only to a verified student account; tuition only to the verified institution after funder approval of institution, amount, period and fee statement; books and other against funder limits, approved beneficiaries and supporting documents.
- Release screen showing provider, property, period and amount before confirming; for cash categories the amount, period, category and last four digits of the verified account.
- Reservation of the approved amount against the escrow account when the instruction is created, released again if the payment is rejected, fails or is reversed, with double-release prevented.
- Bank-release batches prepared by an Admin and authorised by a Super Admin or designated approver, with maker-checker enforced.
- Exception handling: Bank Verification Failed, Insufficient Escrow Balance, Rejected, Failed, Reversed, Returned, Under Review, each with reason, notifications and authorised re-release.

## Phase 4 — Dashboards, statements, reconciliation and audit

- University, funder, student and merchant views with exactly the content listed in the specification.
- Every payment and statement line showing gross, fee rate, fee amount, fee payer, net recipient amount and settlement status.
- Settlement reconciliation against instructions, proof of payment, payment reminders for unreleased accommodation, dispute/refund/reversal workflows.
- Excel and PDF downloads throughout, and a complete audit log across uploads, validation, approvals, changes, fee rules, releases, payments, reversals and user activity.

## Access

Six roles governed by existing role checks and database access rules: Super Admin, Grow-Link Admin, University Fund Administrator, University Approver, Funder, Student, Merchant/Provider. Funder data is separated funder by funder and university data university by university; no role can approve its own work.

## Technical notes

- New tables: `pay_batches`, `pay_batch_items`, `pay_batch_events`, `pay_upload_errors`, `pay_fee_rules`, `pay_fee_rule_audit`, `pay_student_bank_accounts`, `pay_programmes`, `pay_disbursements`, plus extensions to `pay_escrow_accounts` (reserved/settled balances) and `pay_authorizations` (fee columns, batch link).
- All logic in `createServerFn` handlers under `src/lib/pay-*.functions.ts` with server-only helpers, following the existing Grow-Link Pay files.
- New role values `university_approver` and `grow_link_admin` added to `app_role`; maker-checker enforced in database triggers, not only in the interface.
- Fee resolution as a database function so it is applied identically at instruction creation, statement rendering and reconciliation.

I will build Phase 1 first and show it to you before continuing.
