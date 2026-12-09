import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Building2, Mail, MapPin, Phone, ShieldCheck, User } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Row = {
  id: string;
  name: string;
  address: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  owner_company: string | null;
  owner_user_id: string | null;
  accreditation_status: string;
  accreditation_expires_on: string | null;
  total_rooms: number | null;
  campus: { name: string | null; university: { name: string | null } | null } | null;
  ownership: string | null;
  owner_university: { name: string | null; short_code: string | null } | null;
};

type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  organization_name: string | null;
};

function Line({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-2 text-sm">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <div>
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="font-medium break-words">{value}</div>
      </div>
    </div>
  );
}

/** Building identity + the provider account responsible for it. */
export function BuildingProviderDetails({ accIds }: { accIds: string[] }) {
  const q = useQuery({
    enabled: accIds.length > 0,
    queryKey: ["provider-dashboard", "building-details", accIds],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accommodations")
        .select(
          "id, name, address, contact_email, contact_phone, owner_company, owner_user_id, accreditation_status, accreditation_expires_on, total_rooms, ownership, owner_university:universities!accommodations_owner_university_id_fkey(name, short_code), campus:campuses(name, university:universities(name))",
        )
        .in("id", accIds)
        .order("name");
      if (error) throw error;
      const rows = (data ?? []) as unknown as Row[];

      const ownerIds = [...new Set(rows.map((r) => r.owner_user_id).filter(Boolean))] as string[];
      let profiles: Profile[] = [];
      if (ownerIds.length) {
        const { data: p } = await supabase
          .from("profiles")
          .select("id, full_name, email, phone, organization_name")
          .in("id", ownerIds);
        profiles = (p ?? []) as Profile[];
      }
      return { rows, profiles };
    },
  });

  if (!accIds.length || q.isLoading || !q.data?.rows.length) return null;
  const { rows, profiles } = q.data;

  return (
    <div className="mb-6 grid gap-4 md:grid-cols-2">
      {rows.map((b) => {
        const owner = profiles.find((p) => p.id === b.owner_user_id) ?? null;
        // University-owned residences: the university's Student Housing unit is the landlord.
        const providerName =
          b.ownership === "university"
            ? `${b.owner_university?.short_code || b.owner_university?.name || "University"} Student Housing`
            : b.owner_company || owner?.organization_name || owner?.full_name || "Not linked yet";
        const uni = b.campus?.university?.name;
        return (
          <Card key={b.id}>
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    <Link
                      to="/admin/accommodations/$accommodationId"
                      params={{ accommodationId: b.id }}
                      className="inline-flex items-center gap-2 text-foreground hover:text-primary underline underline-offset-2"
                      aria-label={`Open ${b.name} building details`}
                    >
                      <Building2 className="h-4 w-4 text-primary" />
                      {b.name}
                    </Link>
                  </CardTitle>
                  <CardDescription>
                    {[b.campus?.name, uni].filter(Boolean).join(" · ") || "No campus linked"}
                  </CardDescription>
                </div>
                <Badge
                  variant={b.accreditation_status === "accredited" ? "default" : "secondary"}
                  className="capitalize"
                >
                  {String(b.accreditation_status).replace(/_/g, " ")}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <Line icon={MapPin} label="Address" value={b.address || "—"} />
              <Line
                icon={ShieldCheck}
                label="Rooms / accreditation expiry"
                value={`${b.total_rooms ?? "—"} rooms · ${
                  b.accreditation_expires_on
                    ? new Date(b.accreditation_expires_on).toLocaleDateString("en-ZA")
                    : "no expiry"
                }`}
              />
              <Line
                icon={User}
                label={b.ownership === "university" ? "Landlord (university-owned)" : "Landlord"}
                value={providerName}
              />
              <Line
                icon={Mail}
                label="Contact email"
                value={b.contact_email || owner?.email || "—"}
              />
              <Line
                icon={Phone}
                label="Contact phone"
                value={b.contact_phone || owner?.phone || "—"}
              />
              {owner?.full_name ? (
                <Line icon={User} label="Account holder" value={owner.full_name} />
              ) : null}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
