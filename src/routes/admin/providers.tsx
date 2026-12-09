import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { CrudTable, type FieldDef } from "@/components/crud-table";
import { Badge } from "@/components/ui/badge";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCan } from "@/lib/rbac";
import {
  ProviderDirectoryCard,
  ProviderRegistrationsCard,
} from "@/components/provider-directory-card";
import { ProviderLoginsCard } from "@/components/provider-logins-card";

export const Route = createFileRoute("/admin/providers")({
  head: () => ({
    meta: [
      { title: "Service providers — Grow-Link Admin" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

type Row = {
  id: string;
  name: string;
  trade: string | null;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  hourly_rate: number | null;
  is_active: boolean;
  owner_user_id: string | null;
  is_on_retainer: boolean | null;
  retainer_monthly_amount: number | null;
};

function Page() {
  const { roles, isSuper } = useCan();
  const providerOnly =
    !isSuper &&
    roles.includes("accommodation_provider") &&
    !roles.some((r) => ["campus_admin", "manager", "university_staff"].includes(r));

  const me = useQuery({
    queryKey: ["auth-uid"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });

  const fields: FieldDef[] = [
    { name: "name", label: "Company name", required: true },
    { name: "trade", label: "Trade", placeholder: "Plumbing, Electrical, Cleaning…" },
    { name: "contact_person", label: "Contact person" },
    { name: "email", label: "Email" },
    { name: "phone", label: "Phone" },
    { name: "hourly_rate", label: "Hourly rate (ZAR)", type: "number", step: "0.01" },
    {
      name: "is_on_retainer",
      label: "On monthly maintenance retainer (labour covered)",
      type: "boolean",
      defaultValue: false,
    },
    {
      name: "retainer_monthly_amount",
      label: "Retainer amount per month (ZAR)",
      type: "number",
      step: "0.01",
    },
    { name: "is_active", label: "Active", type: "boolean", defaultValue: true },
  ];
  return (
    <div>
      <PageHeader
        title="Service providers"
        description={
          providerOnly
            ? "Contractors who handle maintenance work. Contractors you add are private to your residences; shared ones are managed centrally."
            : "Contractors who handle maintenance work."
        }
      />
      <div className="mb-6 space-y-6">
        {providerOnly ? <ProviderRegistrationsCard scope="own" /> : <ProviderRegistrationsCard />}
        {!providerOnly ? <ProviderLoginsCard /> : null}
        <ProviderDirectoryCard />
      </div>
      <CrudTable<Row>
        table="service_providers"
        title="Service providers"
        fields={fields}
        searchPlaceholder="Search name, trade, contact…"
        searchText={(r) =>
          [r.name, r.trade, r.contact_person, r.email, r.phone].filter(Boolean).join(" ")
        }
        createDefaults={
          providerOnly && me.data
            ? { owner_user_id: me.data, registration_status: "pending" }
            : undefined
        }
        columns={[
          { header: "Name", render: (r) => <span className="font-medium">{r.name}</span> },
          { header: "Trade", render: (r) => r.trade ?? "—" },
          { header: "Contact", render: (r) => r.contact_person ?? "—" },
          { header: "Phone", render: (r) => r.phone ?? "—" },
          {
            header: "Rate",
            render: (r) =>
              r.hourly_rate ? `R ${Number(r.hourly_rate).toLocaleString("en-ZA")}/h` : "—",
          },
          {
            header: "Retainer",
            render: (r) =>
              r.is_on_retainer ? (
                <Badge className="bg-success-soft text-success-ink border-success-soft">
                  {r.retainer_monthly_amount
                    ? `R ${Number(r.retainer_monthly_amount).toLocaleString("en-ZA")}/m`
                    : "On retainer"}
                </Badge>
              ) : (
                <span className="text-muted-foreground">Materials + labour</span>
              ),
          },
          {
            header: "Owner",
            render: (r) =>
              r.owner_user_id ? (
                <Badge variant={r.owner_user_id === me.data ? "default" : "outline"}>
                  {r.owner_user_id === me.data ? "Mine" : "Private"}
                </Badge>
              ) : (
                <Badge variant="outline">Shared</Badge>
              ),
          },
          { header: "Active", render: (r) => (r.is_active ? "Yes" : "No") },
        ]}
      />
    </div>
  );
}
