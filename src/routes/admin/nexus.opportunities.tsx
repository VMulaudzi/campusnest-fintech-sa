import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { CrudTable, type FieldDef } from "@/components/crud-table";
import { Badge } from "@/components/ui/badge";
import { OpportunityDeletionLog } from "@/components/opportunity-deletion-log";
import { CAREER_FIELDS, OPPORTUNITY_TYPES, opportunityTypeLabel } from "@/lib/nexus-fields";

export const Route = createFileRoute("/admin/nexus/opportunities")({
  head: () => ({
    meta: [{ title: "Opportunities — Grow-Link Nexus" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

type Row = {
  id: string;
  type: string;
  title: string;
  provider_org: string;
  sector: string | null;
  province: string | null;
  closes_at: string | null;
  is_active: boolean;
};

const TYPES = OPPORTUNITY_TYPES;
const FIELD_OPTIONS = CAREER_FIELDS.map((f) => ({
  value: f.label,
  label: `${f.label} — ${f.group}`,
}));

function Page() {
  const fields: FieldDef[] = [
    {
      name: "type",
      label: "Type",
      type: "select",
      required: true,
      options: TYPES,
      defaultValue: "bursary",
    },
    { name: "title", label: "Title", required: true },
    { name: "provider_org", label: "Provider / employer", required: true },
    { name: "sector", label: "Career field", type: "select", options: FIELD_OPTIONS },
    { name: "province", label: "Province", placeholder: "Gauteng, Western Cape…" },
    { name: "location", label: "Location" },
    { name: "description", label: "Description", type: "textarea" },
    { name: "application_url", label: "Application URL" },
    { name: "opens_at", label: "Opens on", type: "date" },
    { name: "closes_at", label: "Closes on", type: "date" },
    { name: "is_active", label: "Active", type: "boolean", defaultValue: true },
  ];

  return (
    <div>
      <PageHeader
        title="Opportunities catalogue"
        description="Bursaries, internships, learnerships, apprenticeships, work placements, graduate programmes, jobs and entrepreneurship funding across every career field — from teaching, social work and law to trades and TVET programmes."
      />
      <CrudTable<Row>
        table="opportunities"
        title="Opportunities"
        fields={fields}
        columns={[
          {
            header: "Title",
            render: (r) => (
              <Link
                to="/opportunities/$id"
                params={{ id: r.id }}
                className="font-medium hover:underline"
              >
                {r.title}
              </Link>
            ),
          },
          {
            header: "Type",
            render: (r) => <Badge variant="secondary">{opportunityTypeLabel(r.type)}</Badge>,
          },
          { header: "Provider", render: (r) => r.provider_org },
          { header: "Field", render: (r) => r.sector ?? "—" },
          { header: "Closes", render: (r) => r.closes_at ?? "—" },
          {
            header: "Status",
            render: (r) =>
              r.is_active ? <Badge>Active</Badge> : <Badge variant="outline">Inactive</Badge>,
          },
        ]}
      />
      <div className="mt-6">
        <OpportunityDeletionLog />
      </div>
    </div>
  );
}
