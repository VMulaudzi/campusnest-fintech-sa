import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { CrudTable, useFkOptions, type FieldDef } from "@/components/crud-table";

export const Route = createFileRoute("/admin/campuses")({
  head: () => ({ meta: [{ title: "Campuses — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

type Row = {
  id: string; name: string; institution: string; city: string | null; province: string | null; address: string | null;
  university_id: string | null;
};

function Page() {
  const unis = useFkOptions("universities", "name");
  // University staff only see campuses of their own university.
  const scope = useQuery({
    queryKey: ["staff-university-id"],
    queryFn: async () => {
      const { data } = await supabase.rpc("staff_university_id" as never);
      return typeof data === "string" ? data : null;
    },
  });
  const scopedUni = scope.data ?? null;
  const fields: FieldDef[] = [
    { name: "name", label: "Campus name", required: true },
    { name: "institution", label: "Institution / university name", required: true },
    { name: "university_id", label: "Institution", type: "select",
      options: unis.data ?? [], placeholder: "Select institution" },
    { name: "city", label: "City" },
    { name: "province", label: "Province" },
    { name: "address", label: "Address", type: "textarea" },
  ];
  if (scope.isLoading) return null;
  return (
    <div>
      <PageHeader title="Campuses"
        description="Campuses grouped by institution. Accommodations link to a campus." />
      <CrudTable<Row>
        table="campuses" title="Campuses" fields={fields} orderBy="name"
        scopeKey={scopedUni ?? "all"}
        filter={scopedUni ? (q) => (q as any).eq("university_id", scopedUni) : undefined}
        columns={[
          { header: "Campus", render: (r) => <span className="font-medium">{r.name}</span> },
          { header: "Institution", render: (r) => r.institution },
          { header: "City", render: (r) => r.city ?? "—" },
          { header: "Province", render: (r) => r.province ?? "—" },
          { header: "Address", render: (r) => r.address ?? "—" },
        ]}
      />
    </div>
  );
}
