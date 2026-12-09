import { OwnershipBadge } from "@/components/ownership-badge";
import { createFileRoute, Outlet, useChildMatches } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { CrudTable, useFkOptions, type FieldDef } from "@/components/crud-table";
import { Badge } from "@/components/ui/badge";
import { AccommodationInstitutionsDialog } from "@/components/accommodation-institutions-dialog";
import { DeleteResidenceButton } from "@/components/delete-residence-button";
import { validateAccommodation } from "@/lib/accommodation-validation";
import { BulkEditAccommodationsDialog } from "@/components/bulk-edit-accommodations-dialog";
import { AccommodationCsvImport } from "@/components/accommodation-csv-import";
import { useMyBuildings, type MyBuilding } from "@/lib/my-buildings";
import { useSignedPhotos } from "@/lib/accommodation-photos";

function PhotoThumb({ id, photos }: { id: string; photos: string[] | null }) {
  const list = photos ?? [];
  const signed = useSignedPhotos(list.slice(0, 1), id);
  const url = list[0] ? signed.data?.[list[0]] : undefined;
  if (!list.length) return <span className="text-xs text-muted-foreground">No photos</span>;
  return (
    <div className="flex items-center gap-1">
      {url ? (
        <img src={url} alt="" className="h-12 w-16 rounded object-cover" />
      ) : (
        <div className="h-12 w-16 rounded bg-muted" />
      )}
      <span className="text-xs text-muted-foreground">{list.length}</span>
    </div>
  );
}

export const Route = createFileRoute("/admin/accommodations")({
  head: () => ({
    meta: [{ title: "Accommodations — Grow-Link Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

type Alloc = { id: string; status: string };
type RoomJoin = { capacity: number | null; allocations: Alloc[] | null };
type CampusJoin = { name: string | null; university: { name: string | null } | null } | null;

type Row = {
  id: string;
  name: string;
  address: string | null;
  total_rooms: number | null;
  accreditation_status: string;
  accreditation_expires_on: string | null;
  campus_id: string | null;
  nsfas_reg_number: string | null;
  owner_company: string | null;
  ownership: string | null;
  photos: string[] | null;
  campus: CampusJoin;
  accommodation_universities: Array<{
    university_id: string;
    university: { name: string | null } | null;
  }> | null;
  rooms: RoomJoin[] | null;
  accreditation_applications: Array<{
    status: string;
    pass_status: string | null;
    valid_until: string | null;
    decision_at: string | null;
    updated_at: string;
  }> | null;
};

// The residence detail page is a child of this route: show it in place of the list.
function Page() {
  const childMatches = useChildMatches();
  return childMatches.length ? <Outlet /> : <AccommodationsList />;
}

function AccommodationsList() {
  const campuses = useFkOptions("campuses", "name");
  const my = useMyBuildings();
  // Providers (and any non-portfolio account) only ever see and manage their own residences.
  const scoped = !!my.data && !my.data.seesAll;
  const myBuildings = my.data?.buildings ?? [];
  const uid = my.data?.diagnostics.userId ?? null;
  // University staff see the residences serving their institution. Row-level
  // rules (staff_sees_accommodation) already scope the list, so no owner filter.
  const roles = my.data?.diagnostics.roles ?? [];
  const universityView = scoped && roles.includes("university_staff");

  const fields: FieldDef[] = [
    { name: "name", label: "Accommodation name", required: true },
    {
      name: "campus_id",
      label: "Campus",
      type: "select",
      options: campuses.data ?? [],
      placeholder: "Select campus",
    },
    { name: "owner_company", label: "Owner / operator company" },
    {
      name: "contact_email",
      label: "Provider sign-in email",
      placeholder: "manager@residence.co.za",
    },
    {
      name: "contact_phone",
      label: "Provider cell number (first-time password)",
      placeholder: "0821234567",
    },
    { name: "address", label: "Address", type: "textarea" },
    {
      name: "distance_from_campus_km",
      label: "Distance from campus (km)",
      type: "number",
      step: "0.1",
    },
    { name: "total_rooms", label: "Total rooms", type: "number" },
    { name: "nsfas_reg_number", label: "Accreditation reference #" },
    {
      name: "accreditation_status",
      label: "Accreditation status",
      type: "select",
      options: [
        { value: "draft", label: "Draft" },
        { value: "pending", label: "Pending" },
        { value: "accredited", label: "Accredited" },
        { value: "expired", label: "Expired" },
        { value: "rejected", label: "Rejected" },
      ],
      defaultValue: "draft",
    },
    { name: "accreditation_expires_on", label: "Accreditation expires on", type: "date" },
    { name: "has_fire_safety_cert", label: "Fire safety certificate", type: "boolean" },
    { name: "has_health_safety_cert", label: "Health & safety certificate", type: "boolean" },
    { name: "has_zoning_cert", label: "Zoning certificate", type: "boolean" },
    { name: "has_wifi", label: "WiFi", type: "boolean" },
    { name: "has_backup_power", label: "Backup power", type: "boolean" },
    { name: "has_study_areas", label: "Study areas", type: "boolean" },
    { name: "has_security_24_7", label: "24/7 security", type: "boolean" },
    { name: "has_daily_meals", label: "Daily meals", type: "boolean" },
    { name: "has_transport_service", label: "Transport service", type: "boolean" },
    { name: "notes", label: "Notes", type: "textarea" },
  ];

  const statusColor = (s: string) =>
    s === "accredited"
      ? "bg-success-soft text-success-ink"
      : s === "pending" || s === "conditional"
        ? "bg-warning-soft text-warning"
        : s === "rejected" || s === "expired"
          ? "bg-destructive-soft text-destructive-soft-foreground"
          : "bg-muted text-foreground";

  const occupancy = (r: Row) => {
    const rooms = r.rooms ?? [];
    const beds = rooms.reduce((n, rm) => n + (rm.capacity ?? 1), 0);
    const active = rooms.reduce(
      (n, rm) =>
        n +
        (rm.allocations ?? []).filter((a) => a.status === "active" || a.status === "pending")
          .length,
      0,
    );
    if (beds === 0) return <span className="text-muted-foreground">—</span>;
    const pct = Math.round((active / beds) * 100);
    const tone = pct >= 90 ? "text-success-ink" : pct >= 60 ? "text-warning" : "text-foreground";
    return (
      <span className={tone}>
        {active}/{beds} <span className="text-xs text-muted-foreground">({pct}%)</span>
      </span>
    );
  };

  // Latest decided application wins; drafts and in-progress reviews never
  // override the residence's recorded status.
  const latestAccreditation = (r: Row) => {
    const decided = (r.accreditation_applications ?? [])
      .filter((a) => a.decision_at && ["accredited", "rejected", "expired"].includes(a.status))
      .sort((a, b) => (b.decision_at ?? "").localeCompare(a.decision_at ?? ""));
    const latest = decided[0];
    if (!latest) return { status: r.accreditation_status, expires: r.accreditation_expires_on };
    const status =
      latest.status === "accredited"
        ? latest.pass_status === "conditional"
          ? "conditional"
          : "accredited"
        : latest.status;
    return { status, expires: latest.valid_until ?? r.accreditation_expires_on };
  };

  const scopedIds = scoped ? myBuildings.map((b: MyBuilding) => b.id) : null;
  const visibleFields = scoped
    ? fields.filter(
        (f) =>
          !["accreditation_status", "accreditation_expires_on", "nsfas_reg_number"].includes(
            f.name,
          ),
      )
    : fields;

  return (
    <div>
      <PageHeader
        title="Accommodations"
        description={
          universityView
            ? "Residences serving your university. Click a residence name for its photos, rooms and accreditation."
            : scoped
              ? "Your residences only. Add a new building here — it starts as a draft until accreditation is reviewed."
              : "Registered residences with owner company, campus, and live bed occupancy."
        }
      />
      {scoped ? null : <AccommodationCsvImport />}
      <CrudTable<Row>
        table="accommodations"
        title="Residences"
        fields={visibleFields}
        validate={(payload) => validateAccommodation(payload)}
        select="*, campus:campuses(name, university:universities(name)), accommodation_universities(university_id, university:universities(name)), rooms(capacity, allocations(id, status)), accreditation_applications(status, pass_status, valid_until, decision_at, updated_at)"
        scopeKey={
          universityView ? `university:${uid ?? "none"}` : scoped ? `owner:${uid ?? "none"}` : "all"
        }
        filter={
          scopedIds && !universityView
            ? (q) =>
                (q as unknown as { in: (c: string, v: string[]) => typeof q }).in(
                  "id",
                  scopedIds.length ? scopedIds : ["00000000-0000-0000-0000-000000000000"],
                )
            : undefined
        }
        createDefaults={
          universityView
            ? { accreditation_status: "draft" }
            : scoped
              ? { owner_user_id: uid, accreditation_status: "draft" }
              : undefined
        }
        rowActions={(r) => (
          <>
            <AccommodationInstitutionsDialog accommodationId={r.id} accommodationName={r.name} />
            {universityView ? null : (
              <DeleteResidenceButton accommodationId={r.id} accommodationName={r.name} />
            )}
          </>
        )}
        enableSelection={!scoped}
        bulkActions={
          scoped
            ? undefined
            : (selected, clear) => (
                <BulkEditAccommodationsDialog
                  selected={selected}
                  clear={clear}
                  campusOptions={campuses.data ?? []}
                />
              )
        }
        columns={[
          { header: "Photos", render: (r) => <PhotoThumb id={r.id} photos={r.photos} /> },
          {
            header: "Name",
            render: (r) => (
              <div>
                <a href={`/admin/accommodations/${r.id}`} className="font-medium hover:underline">
                  {r.name}
                </a>
                {r.address && (
                  <div className="text-xs text-muted-foreground line-clamp-1">{r.address}</div>
                )}
              </div>
            ),
          },
          {
            header: "Institutions served",
            render: (r) => {
              const served = (r.accommodation_universities ?? [])
                .map((l) => l.university?.name)
                .filter((n): n is string => !!n);
              const names = served.length
                ? served
                : r.campus?.university?.name
                  ? [r.campus.university.name]
                  : [];
              if (!names.length) return "—";
              return (
                <div className="flex flex-wrap gap-1">
                  {names.map((n) => (
                    <Badge key={n} variant="secondary" className="font-normal">
                      {n}
                    </Badge>
                  ))}
                </div>
              );
            },
          },
          { header: "Type", render: (r) => <OwnershipBadge ownership={r.ownership} /> },
          { header: "Campus", render: (r) => r.campus?.name ?? "—" },
          { header: "Landlord", render: (r) => r.owner_company ?? "—" },
          { header: "Occupancy", render: occupancy },
          {
            header: "Status",
            render: (r) => {
              const acc = latestAccreditation(r);
              return <Badge className={statusColor(acc.status)}>{acc.status}</Badge>;
            },
          },
          { header: "Expires", render: (r) => latestAccreditation(r).expires ?? "—" },
        ]}
      />
    </div>
  );
}
