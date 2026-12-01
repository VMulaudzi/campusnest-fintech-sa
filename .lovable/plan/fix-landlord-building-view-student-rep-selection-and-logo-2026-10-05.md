# Fix landlord building view, student rep selection, and logo

## What will change
- Correct the oversized/cropped Grow-Link logo on the public home page and keep it readable on mobile.
- Change each landlord **Open building** action to open the residence-focused dashboard, filtered to that building.
- Keep the focused view scoped to one residence so its students, rooms/bed occupancy, allocations, maintenance, invoices, and related records are shown together.
- Add a clear route from the selected building to **Bus schedules & student reps**, preselecting that residence.
- Keep student-rep appointment limited to already allocated residents with existing sign-ins, with the current maximum of two active reps per residence.

## Verification
- Check Fulo 45P and Fulo 885P links open their own filtered information.
- Confirm the logo fits correctly at mobile and desktop sizes.
- Confirm the student-rep picker opens for the selected building and lists its allocated residents.

## Technical details
- Reuse the existing residence dashboard queries and the existing residence-rep records; no new student accounts or duplicate resident data will be created.
- Pass the building identifier through validated page search parameters so direct links remain building-specific.
