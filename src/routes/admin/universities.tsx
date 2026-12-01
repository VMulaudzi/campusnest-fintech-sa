import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { CrudTable, type FieldDef } from "@/components/crud-table";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/admin/universities")({
  head: () => ({ meta: [{ title: "Universities — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

type Row = {
  id: string; name: string; short_code: string | null; province: string | null;
  institution_type: string; website: string | null;
};

const PROVINCES = [
  "Eastern Cape", "Free State", "Gauteng", "KwaZulu-Natal", "Limpopo",
  "Mpumalanga", "North West", "Northern Cape", "Western Cape",
];

function Page() {
  const fields: FieldDef[] = [
    { name: "name", label: "Institution name", required: true },
    { name: "short_code", label: "Short code (e.g. UCT)" },
    { name: "province", label: "Province", type: "select",
      options: PROVINCES.map((p) => ({ value: p, label: p })) },
    { name: "institution_type", label: "Type", type: "select", required: true,
      defaultValue: "university",
      options: [
        { value: "university", label: "University" },
        { value: "university_of_technology", label: "University of Technology" },
        { value: "tvet_college", label: "TVET College" },
        { value: "private", label: "Private Institution" },
      ] },
    { name: "website", label: "Website" },
  ];

  return (
    <div>
      <PageHeader title="Universities & institutions"
        description="Reference list of tertiary institutions. Campuses are linked to an institution." />
      <CrudTable<Row>
        table="universities" title="Institutions" fields={fields} orderBy="name"
        select="id, name, short_code, province, institution_type, website, verified, created_at"
        columns={[
          { header: "Name", render: (r) => <span className="font-medium">{r.name}</span> },
          { header: "Code", render: (r) => r.short_code ?? "—" },
          { header: "Province", render: (r) => r.province ?? "—" },
          { header: "Type", render: (r) => <Badge variant="secondary">{r.institution_type.replaceAll("_", " ")}</Badge> },
          { header: "Website", render: (r) => r.website
            ? <a className="text-primary underline" href={r.website} target="_blank" rel="noreferrer">Link</a>
            : "—" },
        ]}
      />
    </div>
  );
}
