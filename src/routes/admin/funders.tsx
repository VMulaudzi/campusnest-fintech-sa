import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { CrudTable, type FieldDef } from "@/components/crud-table";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/admin/funders")({
  head: () => ({
    meta: [{ title: "Funders — Grow-Link Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

type Row = {
  id: string;
  name: string;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  funder_type: string | null;
  thrive_opt_in: boolean | null;
  thrive_notes: string | null;
};

function Page() {
  const fields: FieldDef[] = [
    { name: "name", label: "Funder name", required: true },
    {
      name: "funder_type",
      label: "Type",
      type: "select",
      defaultValue: "nsfas",
      options: [
        { value: "nsfas", label: "NSFAS" },
        { value: "dhet", label: "DHET" },
        { value: "corporate", label: "Corporate" },
        { value: "private", label: "Private" },
      ],
    },
    { name: "contact_person", label: "Contact person" },
    { name: "email", label: "Email" },
    { name: "phone", label: "Phone" },
    { name: "thrive_opt_in", label: "Adopts Grow-Link Thrive", type: "boolean" },
    { name: "thrive_notes", label: "Thrive focus areas", type: "textarea" },
  ];
  return (
    <div>
      <PageHeader
        title="Funders"
        description="Organisations that provide bursaries paid through Grow-Link. Funders can adopt Grow-Link Thrive to add student success support to their bursaries."
      />
      <CrudTable<Row>
        table="funders"
        title="Funders"
        fields={fields}
        columns={[
          { header: "Name", render: (r) => <span className="font-medium">{r.name}</span> },
          { header: "Type", render: (r) => r.funder_type },
          { header: "Contact", render: (r) => r.contact_person ?? "—" },
          { header: "Email", render: (r) => r.email ?? "—" },
          {
            header: "Thrive",
            render: (r) =>
              r.thrive_opt_in ? (
                <Badge className="border-0 bg-primary/10 text-primary">Adopted</Badge>
              ) : (
                <span className="text-muted-foreground">—</span>
              ),
          },
        ]}
      />
    </div>
  );
}
