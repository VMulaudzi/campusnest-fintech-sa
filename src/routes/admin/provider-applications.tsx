import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { CrudTable, type FieldDef } from "@/components/crud-table";
import { Badge } from "@/components/ui/badge";
import { ProviderQuotationDialog } from "@/components/provider-quotation-dialog";
import { ProviderDocumentReviewQueue } from "@/components/provider-document-checklist";

export const Route = createFileRoute("/admin/provider-applications")({
  head: () => ({
    meta: [
      { title: "Provider applications — Grow-Link Admin" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

type Row = {
  id: string;
  company_name: string;
  property_name: string;
  contact_person: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  city: string | null;
  province: string | null;
  total_rooms: number | null;
  monthly_rate_min: number | null;
  monthly_rate_max: number | null;
  agreed_fee_per_student: number | null;
  status: string;
  reviewer_notes: string | null;
  created_at: string;
};

const STATUS: Array<{ value: string; label: string }> = [
  { value: "submitted", label: "Submitted" },
  { value: "under_review", label: "Under review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "onboarded", label: "Onboarded" },
];

const TONE: Record<string, string> = {
  submitted: "bg-info-soft text-info",
  under_review: "bg-warning-soft text-warning",
  approved: "bg-success-soft text-success-ink",
  onboarded: "bg-success text-success-foreground",
  rejected: "bg-destructive/10 text-destructive",
};

function Page() {
  const fields: FieldDef[] = [
    { name: "company_name", label: "Company / owner", required: true },
    { name: "property_name", label: "Property name", required: true },
    { name: "contact_person", label: "Contact person" },
    { name: "contact_email", label: "Email" },
    { name: "contact_phone", label: "Phone" },
    { name: "city", label: "City" },
    { name: "province", label: "Province" },
    { name: "total_rooms", label: "Total rooms", type: "number" },
    { name: "monthly_rate_min", label: "Rate from (R)", type: "number" },
    { name: "monthly_rate_max", label: "Rate to (R)", type: "number" },
    {
      name: "agreed_fee_per_student",
      label: "Quoted monthly fee per building (R)",
      type: "number",
    },
    { name: "status", label: "Status", type: "select", options: STATUS, defaultValue: "submitted" },
    { name: "reviewer_notes", label: "Reviewer notes", type: "textarea" },
  ];

  return (
    <div>
      <PageHeader
        title="Provider applications"
        description="Property owners applying to have their residence managed on Grow-Link. Approve, email a quotation, then onboard the property once the provider accepts. Fee schedule (per building, per month): under 50 students R400 · under 100 R500 · under 200 R700 · under 300 R900 · 400+ R1 000."
      />
      <CrudTable<Row>
        table="provider_applications"
        title="Applications"
        fields={fields}
        orderBy="created_at"
        searchText={(r) =>
          `${r.company_name} ${r.property_name} ${r.contact_person ?? ""} ${r.city ?? ""}`
        }
        searchPlaceholder="Search company, property, city…"
        filters={[
          {
            key: "status",
            label: "Status",
            options: STATUS,
            match: (r, v) => r.status === v,
          },
        ]}
        rowActions={(r) => (
          <ProviderQuotationDialog row={r} onDone={() => window.location.reload()} />
        )}
        exportFilename="provider-applications"
        exportColumns={[
          { header: "Company", value: (r) => r.company_name },
          { header: "Property", value: (r) => r.property_name },
          { header: "Contact", value: (r) => r.contact_person ?? "" },
          { header: "Email", value: (r) => r.contact_email ?? "" },
          { header: "City", value: (r) => r.city ?? "" },
          { header: "Rooms", value: (r) => r.total_rooms ?? "" },
          { header: "Status", value: (r) => r.status },
        ]}
        columns={[
          {
            header: "Property",
            render: (r) => (
              <div>
                <div className="font-medium">{r.property_name}</div>
                <div className="text-xs text-muted-foreground">{r.company_name}</div>
              </div>
            ),
          },
          {
            header: "Contact",
            render: (r) => (
              <div className="text-sm">
                <div>{r.contact_person ?? "—"}</div>
                <div className="text-xs text-muted-foreground">
                  {r.contact_email ?? r.contact_phone ?? ""}
                </div>
              </div>
            ),
          },
          {
            header: "Location",
            render: (r) => [r.city, r.province].filter(Boolean).join(", ") || "—",
          },
          { header: "Rooms", render: (r) => r.total_rooms ?? "—" },
          {
            header: "Rate",
            render: (r) =>
              r.monthly_rate_min
                ? `R${r.monthly_rate_min}${r.monthly_rate_max ? ` – R${r.monthly_rate_max}` : ""}`
                : "—",
          },
          {
            header: "Quoted fee",
            render: (r) => (r.agreed_fee_per_student ? `R${r.agreed_fee_per_student}` : "—"),
          },
          {
            header: "Status",
            render: (r) => (
              <Badge className={TONE[r.status] ?? "bg-muted text-foreground"}>
                {STATUS.find((s) => s.value === r.status)?.label ?? r.status}
              </Badge>
            ),
          },
        ]}
      />
      <div className="mt-6">
        <ProviderDocumentReviewQueue />
      </div>
    </div>
  );
}
