import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { CrudTable, type FieldDef } from "@/components/crud-table";
import { Badge } from "@/components/ui/badge";
import {
  PARTNER_KIND_LABELS,
  VERIFICATION_STATUS_LABELS,
  type PartnerKind,
  type PartnerVerification,
  type PartnerVerificationStatus,
} from "@/lib/partner-verification";

export const Route = createFileRoute("/admin/partner-verifications")({
  head: () => ({
    meta: [
      { title: "Partner verifications — Grow-Link Admin" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const STATUS: Array<{ value: PartnerVerificationStatus; label: string }> = (
  ["pending", "under_review", "more_info", "approved", "rejected"] as PartnerVerificationStatus[]
).map((value) => ({ value, label: VERIFICATION_STATUS_LABELS[value] }));

const KINDS: Array<{ value: PartnerKind; label: string }> = (
  ["accommodation_provider", "funder"] as PartnerKind[]
).map((value) => ({ value, label: PARTNER_KIND_LABELS[value] }));

const TONE: Record<string, string> = {
  pending: "bg-info-soft text-info",
  under_review: "bg-warning-soft text-warning",
  more_info: "bg-warning-soft text-warning",
  approved: "bg-success-soft text-success-ink",
  rejected: "bg-destructive/10 text-destructive",
};

function Page() {
  const fields: FieldDef[] = [
    { name: "status", label: "Decision", type: "select", options: STATUS, defaultValue: "pending" },
    { name: "reviewer_notes", label: "Reviewer notes (shown to the partner)", type: "textarea" },
  ];

  return (
    <div>
      <PageHeader
        title="Partner verifications"
        description="Eligibility checks for accommodation providers and bursary funders. Their console stays locked until you approve the request."
      />
      <CrudTable<PartnerVerification>
        table="partner_verifications"
        title="Verification requests"
        fields={fields}
        orderBy="created_at"
        searchText={(r) =>
          `${r.organization_name} ${r.registration_number ?? ""} ${r.contact_person ?? ""} ${r.contact_email ?? ""}`
        }
        searchPlaceholder="Search organisation, registration, contact…"
        filters={[
          { key: "status", label: "Status", options: STATUS, match: (r, v) => r.status === v },
          { key: "partner_kind", label: "Partner type", options: KINDS, match: (r, v) => r.partner_kind === v },
        ]}
        exportFilename="partner-verifications"
        exportColumns={[
          { header: "Organisation", value: (r) => r.organization_name },
          { header: "Type", value: (r) => PARTNER_KIND_LABELS[r.partner_kind] },
          { header: "Registration", value: (r) => r.registration_number ?? "" },
          { header: "Contact", value: (r) => r.contact_person ?? "" },
          { header: "Email", value: (r) => r.contact_email ?? "" },
          { header: "Status", value: (r) => VERIFICATION_STATUS_LABELS[r.status] },
        ]}
        columns={[
          {
            header: "Organisation",
            render: (r) => (
              <div>
                <div className="font-medium">{r.organization_name}</div>
                <div className="text-xs text-muted-foreground">
                  {PARTNER_KIND_LABELS[r.partner_kind]}
                  {r.registration_number ? ` · ${r.registration_number}` : ""}
                </div>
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
            header: "Scale",
            render: (r) =>
              r.partner_kind === "accommodation_provider"
                ? `${r.properties_count ?? "—"} properties · ${r.total_rooms ?? "—"} rooms`
                : r.fund_size
                  ? `R${Number(r.fund_size).toLocaleString()}`
                  : "—",
          },
          { header: "Province", render: (r) => r.province ?? "—" },
          {
            header: "Submitted",
            render: (r) => new Date(r.created_at).toLocaleDateString(),
          },
          {
            header: "Status",
            render: (r) => (
              <Badge className={TONE[r.status] ?? "bg-muted text-foreground"}>
                {VERIFICATION_STATUS_LABELS[r.status]}
              </Badge>
            ),
          },
        ]}
      />
    </div>
  );
}
