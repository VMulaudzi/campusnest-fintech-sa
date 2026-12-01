# Bulk upload for funded students and accommodation merchants

Two new staff upload screens in Grow-Link Pay, plus an automatic consistency check that compares every accommodation line against the real residence profile before any money is loaded.

## 1. Funded students bulk upload — `/admin/pay-bulk-upload`

One page, four steps on screen:

1. **Choose the run** — target month, university and funder (the month drives which monthly batch the rows land in).
2. **Upload the spreadsheet** — the funded-student workbook (.xlsx or .csv). A "Download template" button gives the exact columns.
3. **Review** — a row-by-row preview showing what will be created or updated for each student, with errors and warnings in plain language and a downloadable error report.
4. **Apply** — creates/updates everything and opens (or reuses) the monthly batch for that university and month.

### What each row can carry

- **Student profile**: full name, student number, ID/passport, mobile, email, university, programme/qualification, year of study, residence status (resident / non-resident).
- **Funding**: funder, bursary/programme, academic year, funding start and end, funding category, monthly amount, approved amount, sponsor reference, recurring, record action (add / amend / suspend / reinstate / terminate).
- **Student banking**: bank name, account holder, account number, account type, branch code, bank verification status. The account number is stored as the last four digits only, matching how the rest of Pay holds bank details.
- **Accommodation merchant**: residence name, merchant code, room/bed reference, monthly rent, lease start and end, invoice reference.

### What applying a file does

- Creates missing student records and updates existing ones (matched on student number, then ID number, then email).
- Creates or updates the student's bank account record, marking it pending verification unless the file says verified.
- Creates or updates the student funding profile (funder, university, academic year, residence status, accommodation link).
- Links accommodation and tuition lines to the right merchant.
- Opens the monthly batch for the chosen month and writes every line into it as a batch item, so the existing validate → approve → load → release flow continues unchanged.
- Nothing is written until Apply is pressed, and any row with a blocking error is skipped and listed.

## 2. Merchant bulk upload — `/admin/pay-merchants-upload`

Same upload / review / apply shape for accommodation providers and institutions:

- Merchant code, name, type (accommodation provider / university / other), linked residence, contact name, email, phone.
- Bank name, account holder, account number (last four kept), branch code, bank reference, account status.
- Rows are matched to existing merchants on merchant code, then on linked residence, then name — so re-uploading a corrected file updates rather than duplicates.
- Merchants that name a residence which does not exist are flagged, with the option to create the merchant unlinked.

## 3. Accommodation consistency check

Runs automatically on the student upload preview and again before a batch is loaded:

- The residence named in the row must exist and be linked to an active merchant.
- The merchant must have banking details on file, otherwise the accommodation line cannot be paid.
- The monthly amount is compared with the student's room allocation rate; a difference is shown as a warning with both figures.
- A student flagged "resident" with no residence, or "non-resident" with an accommodation line, is flagged.
- The residence must be accredited and belong to the chosen university's campus list; anything else is a warning staff can override with a reason.

A summary bar shows how many rows are ready, how many carry warnings, and how many are blocked.

## Technical notes

- Migration: add `merchant_code`, `bank_name`, `account_holder`, `account_number_last4`, `branch_code`, `bank_status` to `public.pay_merchants` (unique index on `merchant_code`), keeping existing columns and RLS as they are.
- New shared validator `src/lib/pay-bulk-upload.ts` (client + server) extending the existing `pay-batch-validation.ts` rules with the profile, banking and accommodation fields.
- New `src/lib/pay-bulk-upload.server.ts` + `.functions.ts` using `requireSessionAuth`, reusing `openMonthlyBatch` / `uploadRows` from `pay-batches.server.ts` and honouring the existing funder/university scoping.
- New `src/lib/pay-merchant-upload.server.ts` + `.functions.ts` for the merchant file.
- Spreadsheet parsing with the `xlsx` package already used by `payment-csv-import.tsx`; templates generated the same way.
- Both pages added to the Grow-Link Pay sidebar group and to `src/lib/rbac.ts` under the same roles as `pay-batches`.
