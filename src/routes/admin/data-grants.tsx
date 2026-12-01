import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Eye, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/admin/data-grants")({
  head: () => ({
    meta: [
      { title: "University & funder data access — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Give universities and bursary funders read-only visibility of the residences you choose, and withdraw it at any time.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="data_grants">
      <Page />
    </RequireModule>
  ),
});

type Account = {
  id: string;
  email: string | null;
  full_name: string | null;
  organization_name: string | null;
  roles: string[];
};

type Building = { id: string; name: string; address: string | null };

type Grant = { id: string; grantee_user_id: string; accommodation_id: string; active: boolean };

function Page() {
  const qc = useQueryClient();
  const [accountQ, setAccountQ] = useState("");
  const [buildingQ, setBuildingQ] = useState("");
  const [granteeId, setGranteeId] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const accountsQ = useQuery({
    queryKey: ["data-grants", "accounts"],
    queryFn: async (): Promise<Account[]> => {
      const [{ data: roles, error: rErr }, { data: profiles, error: pErr }] = await Promise.all([
        supabase.from("user_roles").select("user_id, role").in("role", ["university_staff", "funder"]),
        supabase.from("profiles").select("id, email, full_name, organization_name"),
      ]);
      if (rErr) throw rErr;
      if (pErr) throw pErr;
      const byUser = new Map<string, string[]>();
      for (const r of roles ?? []) {
        const list = byUser.get(r.user_id as string) ?? [];
        list.push(r.role as string);
        byUser.set(r.user_id as string, list);
      }
      return (profiles ?? [])
        .filter((p) => byUser.has(p.id as string))
        .map((p) => ({
          id: p.id as string,
          email: p.email as string | null,
          full_name: p.full_name as string | null,
          organization_name: p.organization_name as string | null,
          roles: byUser.get(p.id as string) ?? [],
        }))
        .sort((a, z) =>
          (a.organization_name ?? a.email ?? "").localeCompare(z.organization_name ?? z.email ?? ""),
        );
    },
  });

  const buildingsQ = useQuery({
    queryKey: ["data-grants", "buildings"],
    queryFn: async (): Promise<Building[]> => {
      const { data, error } = await supabase
        .from("accommodations")
        .select("id, name, address")
        .order("name");
      if (error) throw error;
      return (data ?? []) as Building[];
    },
  });

  const grantsQ = useQuery({
    queryKey: ["data-grants", "grants"],
    queryFn: async (): Promise<Grant[]> => {
      const { data, error } = await supabase
        .from("data_access_grants")
        .select("id, grantee_user_id, accommodation_id, active");
      if (error) throw error;
      return (data ?? []) as Grant[];
    },
  });

  const accounts = accountsQ.data ?? [];
  const buildings = useMemo(() => buildingsQ.data ?? [], [buildingsQ.data]);
  const grants = useMemo(() => grantsQ.data ?? [], [grantsQ.data]);

  const activeForGrantee = useMemo(
    () =>
      new Set(
        grants.filter((g) => g.active && g.grantee_user_id === granteeId).map((g) => g.accommodation_id),
      ),
    [grants, granteeId],
  );

  const filteredAccounts = accounts.filter((a) => {
    const t = accountQ.trim().toLowerCase();
    if (!t) return true;
    return [a.email, a.full_name, a.organization_name].some((v) => (v ?? "").toLowerCase().includes(t));
  });

  const filteredBuildings = buildings.filter((b) => {
    const t = buildingQ.trim().toLowerCase();
    if (!t) return true;
    return [b.name, b.address].some((v) => (v ?? "").toLowerCase().includes(t));
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["data-grants"] });
    void qc.invalidateQueries({ queryKey: ["my-buildings"] });
  };

  const setGrants = useMutation({
    mutationFn: async ({ ids, active }: { ids: string[]; active: boolean }) => {
      if (!granteeId) throw new Error("Pick a university or funder account first");
      if (ids.length === 0) throw new Error("Pick at least one residence");
      const { data: userRes } = await supabase.auth.getUser();
      const rows = ids.map((accommodation_id) => ({
        grantee_user_id: granteeId,
        accommodation_id,
        active,
        granted_by: userRes.user?.id ?? null,
      }));
      const { error } = await supabase
        .from("data_access_grants")
        .upsert(rows, { onConflict: "grantee_user_id,accommodation_id" });
      if (error) throw error;
      return ids.length;
    },
    onSuccess: (n, vars) => {
      toast.success(
        vars.active
          ? `Read-only access granted for ${n} residence${n === 1 ? "" : "s"}`
          : `Access withdrawn for ${n} residence${n === 1 ? "" : "s"}`,
      );
      setPicked(new Set());
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const loading = accountsQ.isLoading || buildingsQ.isLoading || grantsQ.isLoading;
  const selected = accounts.find((a) => a.id === granteeId) ?? null;

  return (
    <div className="p-6">
      <PageHeader
        title="University & funder data access"
        description="Universities and bursary funders see nothing by default. Choose the residences each of them may view — read-only, and revocable at any time."
      />

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">1 · Choose an institution</CardTitle>
              <CardDescription>{accounts.length} university and funder accounts</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Input
                placeholder="Search institution or email"
                value={accountQ}
                onChange={(e) => setAccountQ(e.target.value)}
              />
              <ul className="max-h-[420px] divide-y overflow-auto rounded-md border">
                {filteredAccounts.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setGranteeId(a.id);
                        setPicked(new Set());
                      }}
                      className={`w-full px-3 py-2 text-left text-sm hover:bg-muted ${
                        a.id === granteeId ? "bg-muted font-medium" : ""
                      }`}
                    >
                      <span className="block truncate">
                        {a.organization_name || a.full_name || a.email || "Account"}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {a.roles.includes("funder") ? "Bursary funder" : "University"} · {a.email}
                      </span>
                    </button>
                  </li>
                ))}
                {filteredAccounts.length === 0 ? (
                  <li className="p-3 text-sm text-muted-foreground">No matching accounts.</li>
                ) : null}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">2 · Choose residences</CardTitle>
              <CardDescription>
                {selected
                  ? `${selected.organization_name || selected.email} · ${activeForGrantee.size} residence${activeForGrantee.size === 1 ? "" : "s"} visible today`
                  : "Pick an account on the left to begin."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  placeholder="Search residence or address"
                  value={buildingQ}
                  onChange={(e) => setBuildingQ(e.target.value)}
                  className="max-w-xs"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setPicked(new Set(filteredBuildings.map((b) => b.id)))}
                >
                  Select all shown
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())}>
                  Clear
                </Button>
                <Badge variant="secondary">{picked.size} selected</Badge>
                <Button
                  size="sm"
                  disabled={!granteeId || picked.size === 0 || setGrants.isPending}
                  onClick={() => setGrants.mutate({ ids: [...picked], active: true })}
                >
                  <Eye className="mr-1 h-4 w-4" /> Grant view access
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!granteeId || picked.size === 0 || setGrants.isPending}
                  onClick={() => setGrants.mutate({ ids: [...picked], active: false })}
                >
                  <Trash2 className="mr-1 h-4 w-4" /> Withdraw
                </Button>
              </div>

              <ul className="max-h-[420px] divide-y overflow-auto rounded-md border">
                {filteredBuildings.map((b) => (
                  <li key={b.id} className="flex items-center gap-3 p-3">
                    <Checkbox
                      checked={picked.has(b.id)}
                      onCheckedChange={() => toggle(b.id)}
                      aria-label={`Select ${b.name}`}
                    />
                    <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{b.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {b.address ?? "No address"}
                      </span>
                    </span>
                    {granteeId && activeForGrantee.has(b.id) ? (
                      <Badge className="gap-1">
                        <Eye className="h-3 w-3" /> Visible
                      </Badge>
                    ) : null}
                  </li>
                ))}
                {filteredBuildings.length === 0 ? (
                  <li className="p-3 text-sm text-muted-foreground">No matching residences.</li>
                ) : null}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
