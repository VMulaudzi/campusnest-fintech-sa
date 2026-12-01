import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { CrudTable, useFkOptions, type FieldDef } from "@/components/crud-table";
import { Badge } from "@/components/ui/badge";
import { VerificationItemsDialog } from "@/components/verification-items-dialog";
import { VerificationReportButton } from "@/components/verification-report-button";

export const Route = createFileRoute("/admin/assets")({
  head: () => ({ meta: [{ title: "Asset verifications — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

type Row = {
  id: string; verification_type: string; performed_at: string;
  notes: string | null; allocation_id: string;
  allocations?: {
    bed_label: string | null;
    students?: { first_name: string | null; last_name: string | null; student_number: string | null } | null;
    rooms?: { room_number: string | null; accommodations?: { name: string | null } | null } | null;
  } | null;
};

const SELECT =
  "*, allocations!asset_verifications_allocation_id_fkey(bed_label, students(first_name, last_name, student_number), rooms(room_number, accommodations(name)))";

function Page() {
  const allocs = useFkOptions("allocations", "id");
  const fields: FieldDef[] = [
    { name: "allocation_id", label: "Allocation (lease)", type: "select", required: true, options: allocs.data ?? [] },
    { name: "verification_type", label: "Type", type: "select", required: true, defaultValue: "intake", options: [
      { value: "intake", label: "Intake (lease start)" }, { value: "exit", label: "Exit (lease end)" },
    ]},
    { name: "notes", label: "Notes", type: "textarea" },
  ];
  const studentName = (r: Row) => {
    const s = r.allocations?.students;
    const n = [s?.first_name, s?.last_name].filter(Boolean).join(" ").trim();
    return n || "—";
  };
  const roomLabel = (r: Row) => {
    const room = r.allocations?.rooms?.room_number;
    if (!room) return "—";
    return r.allocations?.bed_label ? `${room}${r.allocations.bed_label}` : room;
  };
  return (
    <div>
      <PageHeader title="Asset verifications"
        description="Intake and exit condition reports for every leased room. Open Items to record per-asset condition (new / good / fair / poor / damaged / missing)." />
      <CrudTable<Row>
        table="asset_verifications" title="Verifications" fields={fields}
        orderBy="performed_at" select={SELECT}
        columns={[
          { header: "Type", render: (r) => <Badge className={r.verification_type === "intake" ? "bg-success-soft text-success-ink" : "bg-warning-soft text-warning"}>{r.verification_type}</Badge> },
          { header: "Student", render: (r) => studentName(r) },
          { header: "Student no.", render: (r) => r.allocations?.students?.student_number ?? "—" },
          { header: "Accommodation", render: (r) => r.allocations?.rooms?.accommodations?.name ?? "—" },
          { header: "Room", render: (r) => roomLabel(r) },
          { header: "Performed at", render: (r) => new Date(r.performed_at).toLocaleString("en-ZA") },
          { header: "Notes", render: (r) => r.notes ?? "—" },
          { header: "Items", render: (r) => <VerificationItemsDialog verificationId={r.id} verificationType={r.verification_type} /> },
          { header: "Report", render: (r) => <VerificationReportButton verificationId={r.id} /> },
        ]}
      />
    </div>
  );
}

