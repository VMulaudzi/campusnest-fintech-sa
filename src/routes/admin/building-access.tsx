import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { invalidateAccessQueries, notifyAccessChanged } from "@/lib/access-events";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Building2, Link2, Link2Off, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/building-access")({
  head: () => ({
    meta: [
      { title: "Grant building access — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Pick any account and grant it dashboard access to all or selected residences in one step.",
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

type UserRow = {
  id: string;
  email: string | null;
  full_name: string | null;
  organization_name: string | null;
  default_building_id: string | null;
};

type Building = {
  id: string;
  name: string;
  address: string | null;
  accreditation_status: string | null;
  owner_user_id: string | null;
  campus_id: string | null;
  campuses: { id: string; name: string | null } | null;
};

function Page() {
  const qc = useQueryClient();
  const [userQ, setUserQ] = useState("");
  const [buildingQ, setBuildingQ] = useState("");
  const [campusFilter, setCampusFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [linkFilter, setLinkFilter] = useState("all");
  const [userId, setUserId] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const usersQuery = useQuery({
    queryKey: ["building-access", "users"],
    queryFn: async (): Promise<UserRow[]> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, full_name, organization_name, default_building_id")
        .order("email");
      if (error) throw error;
      return (data ?? []) as UserRow[];
    },
  });

  const buildingsQuery = useQuery({
    queryKey: ["building-access", "buildings"],
    queryFn: async (): Promise<Building[]> => {
      const { data, error } = await supabase
        .from("accommodations")
        .select("id, name, address, accreditation_status, owner_user_id, campus_id, campuses(id, name)")
        .order("name");
      if (error) throw error;
      return (data ?? []) as unknown as Building[];
    },
  });

  const rolesQuery = useQuery({
    queryKey: ["building-access", "roles", userId],
    enabled: !!userId,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId as string);
      if (error) throw error;
      return (data ?? []).map((r) => r.role as string);
    },
  });

  const users = usersQuery.data ?? [];
  const buildings = useMemo(() => buildingsQuery.data ?? [], [buildingsQuery.data]);
  const selectedUser = users.find((u) => u.id === userId) ?? null;
  const linked = useMemo(
    () => buildings.filter((b) => b.owner_user_id === userId),
    [buildings, userId],
  );

  const filteredUsers = users.filter((u) => {
    const t = userQ.trim().toLowerCase();
    if (!t) return true;
    return [u.email, u.full_name, u.organization_name].some((v) =>
      (v ?? "").toLowerCase().includes(t),
    );
  });

  const campusOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of buildings) {
      if (b.campus_id) map.set(b.campus_id, b.campuses?.name ?? "Unnamed campus");
    }
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, z) =>
      a.name.localeCompare(z.name),
    );
  }, [buildings]);

  const statusOptions = useMemo(
    () =>
      Array.from(new Set(buildings.map((b) => b.accreditation_status).filter(Boolean))) as string[],
    [buildings],
  );

  const filteredBuildings = buildings.filter((b) => {
    const t = buildingQ.trim().toLowerCase();
    if (t && ![b.name, b.address, b.campuses?.name].some((v) => (v ?? "").toLowerCase().includes(t)))
      return false;
    if (campusFilter === "none" ? !!b.campus_id : campusFilter !== "all" && b.campus_id !== campusFilter)
      return false;
    if (statusFilter !== "all" && (b.accreditation_status ?? "") !== statusFilter) return false;
    if (linkFilter === "unlinked" && b.owner_user_id) return false;
    if (linkFilter === "mine" && b.owner_user_id !== userId) return false;
    if (linkFilter === "elsewhere" && (!b.owner_user_id || b.owner_user_id === userId)) return false;
    return true;
  });

  const filtersActive =
    campusFilter !== "all" || statusFilter !== "all" || linkFilter !== "all" || !!buildingQ.trim();

  // Snapshot of ownership before a change, so a mistaken bulk action can be rolled back.
  type Snapshot = {
    owners: { id: string; owner_user_id: string | null }[];
    defaults: { user_id: string; building_id: string }[];
  };

  const invalidateAll = (affected: (string | null | undefined)[] = []) => {
    invalidateAccessQueries(qc);
    // Broadcast so affected provider sessions refetch without a reload.
    notifyAccessChanged([...affected, userId]);
  };

  const takeSnapshot = async (ids: string[]): Promise<Snapshot> => {
    const { data: owners, error } = await supabase
      .from("accommodations")
      .select("id, owner_user_id")
      .in("id", ids);
    if (error) throw error;
    const { data: defaults } = await supabase
      .from("profiles")
      .select("id, default_building_id")
      .in("default_building_id", ids);
    return {
      owners: (owners ?? []) as { id: string; owner_user_id: string | null }[],
      defaults: (defaults ?? []).map((p) => ({
        user_id: p.id as string,
        building_id: p.default_building_id as string,
      })),
    };
  };

  const undo = useMutation({
    mutationFn: async (snap: Snapshot) => {
      for (const row of snap.owners) {
        const { error } = await supabase
          .from("accommodations")
          .update({ owner_user_id: row.owner_user_id })
          .eq("id", row.id);
        if (error) throw error;
      }
      for (const d of snap.defaults) {
        await supabase
          .from("profiles")
          .update({ default_building_id: d.building_id })
          .eq("id", d.user_id);
      }
      return snap.owners.length;
    },
    onSuccess: (n) => {
      toast.success(`Reverted ${n} building${n === 1 ? "" : "s"} to their previous access`);
      invalidateAll();
    },
    onError: (e: Error) => toast.error(`Couldn't undo: ${e.message}`),
  });

  const offerUndo = (message: string, snap: Snapshot) =>
    toast.success(message, {
      duration: 12000,
      action: { label: "Undo", onClick: () => undo.mutate(snap) },
    });

  const grant = useMutation({
    mutationFn: async ({ ids }: { ids: string[] }) => {
      if (!userId) throw new Error("Pick an account first");
      if (ids.length === 0) throw new Error("Pick at least one building");
      const snapshot = await takeSnapshot(ids);
      // Provider role is what unlocks the residence dashboard for non-portfolio accounts.
      const roles = rolesQuery.data ?? [];
      const portfolio = roles.some((r) =>
        ["super_admin", "manager", "campus_admin"].includes(r),
      );
      if (!portfolio && !roles.includes("accommodation_provider")) {
        const { error: rErr } = await supabase
          .from("user_roles")
          .insert({ user_id: userId, role: "accommodation_provider" });
        if (rErr) throw rErr;
      }
      const { error } = await supabase
        .from("accommodations")
        .update({ owner_user_id: userId })
        .in("id", ids);
      if (error) throw error;
      return { n: ids.length, snapshot };
    },
    onSuccess: ({ n, snapshot }) => {
      offerUndo(`Access granted to ${n} building${n === 1 ? "" : "s"}`, snapshot);
      setPicked(new Set());
      invalidateAll();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const revoke = useMutation({
    mutationFn: async ({ ids }: { ids: string[] }) => {
      if (ids.length === 0) throw new Error("Pick at least one building");
      const snapshot = await takeSnapshot(ids);
      const { error } = await supabase
        .from("accommodations")
        .update({ owner_user_id: null })
        .in("id", ids);
      if (error) throw error;
      await supabase
        .from("profiles")
        .update({ default_building_id: null })
        .in("default_building_id", ids);
      return { n: ids.length, snapshot };
    },
    onSuccess: ({ n, snapshot }) => {
      offerUndo(`Access removed from ${n} building${n === 1 ? "" : "s"}`, snapshot);
      setPicked(new Set());
      invalidateAll();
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

  const loading = usersQuery.isLoading || buildingsQuery.isLoading;
  const busy = grant.isPending || revoke.isPending;

  return (
    <div className="p-6">
      <PageHeader
        title="Grant building access"
        description="Pick any account, then link it to all or selected residences so the residence dashboard opens immediately."
      />

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : usersQuery.isError || buildingsQuery.isError ? (
        <Card>
          <CardHeader>
            <CardTitle>Couldn't load accounts or buildings</CardTitle>
            <CardDescription>
              {((usersQuery.error ?? buildingsQuery.error) as Error | undefined)?.message}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              onClick={() => {
                void usersQuery.refetch();
                void buildingsQuery.refetch();
              }}
            >
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">1 · Choose an account</CardTitle>
              <CardDescription>{users.length} accounts</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Input
                placeholder="Search by name, company or email"
                value={userQ}
                onChange={(e) => setUserQ(e.target.value)}
              />
              <ul className="max-h-[420px] divide-y overflow-auto rounded-md border">
                {filteredUsers.map((u) => (
                  <li key={u.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setUserId(u.id);
                        setPicked(new Set());
                      }}
                      className={`w-full px-3 py-2 text-left text-sm hover:bg-muted ${
                        u.id === userId ? "bg-muted font-medium" : ""
                      }`}
                    >
                      <span className="block truncate">
                        {u.organization_name || u.full_name || u.email || "Account"}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">{u.email}</span>
                    </button>
                  </li>
                ))}
                {filteredUsers.length === 0 ? (
                  <li className="p-3 text-sm text-muted-foreground">No matching accounts.</li>
                ) : null}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">2 · Choose buildings</CardTitle>
              <CardDescription>
                {selectedUser
                  ? `${selectedUser.organization_name || selectedUser.full_name || selectedUser.email} · ${linked.length} linked today`
                  : "Pick an account on the left to begin."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  placeholder="Search name, address or campus"
                  value={buildingQ}
                  onChange={(e) => setBuildingQ(e.target.value)}
                  className="max-w-xs"
                />
                <Select value={campusFilter} onValueChange={setCampusFilter}>
                  <SelectTrigger className="w-[190px]">
                    <SelectValue placeholder="Campus" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All campuses</SelectItem>
                    {campusOptions.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                    <SelectItem value="none">No campus set</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder="Accreditation" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any accreditation</SelectItem>
                    {statusOptions.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s.replace(/_/g, " ")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={linkFilter} onValueChange={setLinkFilter}>
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder="Link status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any link status</SelectItem>
                    <SelectItem value="unlinked">Unlinked</SelectItem>
                    <SelectItem value="mine">Linked to this account</SelectItem>
                    <SelectItem value="elsewhere">Linked elsewhere</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setPicked(new Set(filteredBuildings.map((b) => b.id)))}
                >
                  Select all{filtersActive ? " shown" : ""}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())}>
                  Clear
                </Button>
                {filtersActive ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setBuildingQ("");
                      setCampusFilter("all");
                      setStatusFilter("all");
                      setLinkFilter("all");
                    }}
                  >
                    Reset filters
                  </Button>
                ) : null}
                <Badge variant="outline">
                  {filteredBuildings.length} of {buildings.length} shown
                </Badge>
                <Badge variant="secondary">{picked.size} selected</Badge>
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
                    <Badge variant="outline">{b.accreditation_status ?? "—"}</Badge>
                    {b.owner_user_id === userId && userId ? (
                      <Badge className="gap-1">
                        <ShieldCheck className="h-3 w-3" /> Linked
                      </Badge>
                    ) : b.owner_user_id ? (
                      <Badge variant="secondary">Linked elsewhere</Badge>
                    ) : null}
                  </li>
                ))}
                {filteredBuildings.length === 0 ? (
                  <li className="p-3 text-sm text-muted-foreground">No matching buildings.</li>
                ) : null}
              </ul>

              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!userId || picked.size === 0 || busy}
                  onClick={() => grant.mutate({ ids: Array.from(picked) })}
                >
                  <Link2 className="mr-1 h-4 w-4" /> Grant access to {picked.size || "selected"}
                </Button>
                <Button
                  variant="secondary"
                  disabled={!userId || busy}
                  onClick={() => grant.mutate({ ids: buildings.map((b) => b.id) })}
                >
                  <Link2 className="mr-1 h-4 w-4" /> Grant access to all {buildings.length} buildings
                </Button>
                <Button
                  variant="outline"
                  disabled={!userId || picked.size === 0 || busy}
                  onClick={() => revoke.mutate({ ids: Array.from(picked) })}
                >
                  <Link2Off className="mr-1 h-4 w-4" /> Remove selected
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Granting also assigns the accommodation provider role when the account has no
                portfolio-wide role, so the residence dashboard loads right away.
              </p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
