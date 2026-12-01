import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { ROLE_LABELS, type AppRole } from "@/lib/rbac";
import { PRESETS, PRESET_MANAGED } from "@/lib/role-presets";
import { AdminInvitationsCard } from "@/components/admin-invitations-card";
import { AdminInvitationAuditCard } from "@/components/admin-invitation-audit";
import { Search, UserPlus, X, ShieldCheck, Layers } from "lucide-react";

export const Route = createFileRoute("/admin/users")({
  head: () => ({
    meta: [
      { title: "Users & roles — Grow-Link Admin" },
      { name: "description", content: "Allocate admin, staff, provider, funder and institution roles to Grow-Link users." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: UsersPage,
});

const ASSIGNABLE: AppRole[] = [
  "super_admin",
  "manager",
  "campus_admin",
  "finance_officer",
  "university_staff",
  "accommodation_provider",
  "funder",
  "employer",
  "student",
];

const GROUPS: Array<{ label: string; roles: AppRole[] }> = [
  { label: "Grow-Link staff", roles: ["super_admin", "manager", "campus_admin", "finance_officer"] },
  { label: "Institutions", roles: ["university_staff"] },
  { label: "Accommodation providers", roles: ["accommodation_provider"] },
  { label: "Bursary funders & employers", roles: ["funder", "employer"] },
  { label: "Students", roles: ["student"] },
];


type Row = {
  id: string;
  email: string | null;
  full_name: string | null;
  organization_name: string | null;
  role_requested: string | null;
  university_id: string | null;
  roles: AppRole[];
};

function UsersPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const [grantEmail, setGrantEmail] = useState("");
  const [grantRole, setGrantRole] = useState<AppRole>("manager");

  const universitiesQ = useQuery({
    queryKey: ["admin-universities-lite"],
    queryFn: async () => {
      const { data, error } = await supabase.from("universities").select("id,name").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const usersQ = useQuery({
    queryKey: ["admin-users"],
    queryFn: async (): Promise<Row[]> => {
      const [{ data: profiles, error: pErr }, { data: roles, error: rErr }] = await Promise.all([
        supabase.from("profiles").select("id,email,full_name,organization_name,role_requested,university_id").order("created_at", { ascending: false }).limit(1000),
        supabase.from("user_roles").select("user_id,role"),
      ]);
      if (pErr) throw pErr;
      if (rErr) throw rErr;
      const byUser = new Map<string, AppRole[]>();
      for (const r of roles ?? []) {
        const list = byUser.get(r.user_id) ?? [];
        list.push(r.role as AppRole);
        byUser.set(r.user_id, list);
      }
      return (profiles ?? []).map((p) => ({ ...p, roles: byUser.get(p.id) ?? [] })) as Row[];
    },
  });

  const setInstitution = useMutation({
    mutationFn: async ({ userId, universityId }: { userId: string; universityId: string | null }) => {
      // Staff scope lives in an admin-controlled assignment table, not the
      // self-editable profile field.
      const { error } = await supabase.rpc("assign_staff_university" as never, {
        _user_id: userId,
        _university_id: universityId,
      } as never);
      if (error) throw error;
      await supabase.from("profiles").update({ university_id: universityId } as never).eq("id", userId);
    },
    onSuccess: () => { toast.success("Institution updated"); qc.invalidateQueries({ queryKey: ["admin-users"] }); },
    onError: (e: Error) => toast.error(e.message),
  });


  const grant = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: AppRole }) => {
      const { error } = await supabase.from("user_roles").insert({ user_id: userId, role });
      if (error && !/duplicate|unique/i.test(error.message)) throw error;
    },
    onSuccess: () => { toast.success("Role granted"); qc.invalidateQueries({ queryKey: ["admin-users"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const applyPreset = useMutation({
    mutationFn: async ({ user, preset }: { user: Row; preset: (typeof PRESETS)[number] }) => {
      const toAdd = preset.roles.filter((r) => !user.roles.includes(r));
      const toRemove = user.roles.filter((r) => PRESET_MANAGED.includes(r) && !preset.roles.includes(r));
      if (toAdd.length) {
        const { error } = await supabase
          .from("user_roles")
          .insert(toAdd.map((role) => ({ user_id: user.id, role })));
        if (error && !/duplicate|unique/i.test(error.message)) throw error;
      }
      if (toRemove.length) {
        const { error } = await supabase
          .from("user_roles")
          .delete()
          .eq("user_id", user.id)
          .in("role", toRemove);
        if (error) throw error;
      }
      return { preset, added: toAdd.length, removed: toRemove.length };
    },
    onSuccess: ({ preset, added, removed }) => {
      toast.success(`${preset.label} preset applied`, {
        description: added || removed ? `${added} role(s) added, ${removed} removed.` : "Already up to date.",
      });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });


  const revoke = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: AppRole }) => {
      const { error } = await supabase.from("user_roles").delete().eq("user_id", userId).eq("role", role);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Role removed"); qc.invalidateQueries({ queryKey: ["admin-users"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const grantByEmail = useMutation({
    mutationFn: async () => {
      const email = grantEmail.trim();
      if (!email) throw new Error("Enter the user's email address");
      const match = (usersQ.data ?? []).find((u) => (u.email ?? "").toLowerCase() === email.toLowerCase());
      if (!match) throw new Error("No account with that email yet — ask them to sign up first.");
      await grant.mutateAsync({ userId: match.id, role: grantRole });
    },
    onSuccess: () => setGrantEmail(""),
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const allowed = groupFilter === "all" ? null : GROUPS.find((g) => g.label === groupFilter)?.roles ?? null;
    return (usersQ.data ?? []).filter((u) => {
      if (allowed && !u.roles.some((r) => allowed.includes(r))) return false;
      if (!q) return true;
      return [u.email, u.full_name, u.organization_name].some((v) => (v ?? "").toLowerCase().includes(q));
    });
  }, [usersQ.data, search, groupFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users & roles"
        description="Allocate console access to Grow-Link staff, institutions, accommodation providers and bursary funders."
      />

      <Card className="shadow-soft">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <UserPlus className="h-4 w-4" /> Grant a role by email
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <Label htmlFor="grant-email">User email</Label>
            <Input id="grant-email" value={grantEmail} onChange={(e) => setGrantEmail(e.target.value)} placeholder="person@example.com" />
          </div>
          <div className="w-full space-y-1.5 sm:w-64">
            <Label>Role</Label>
            <Select value={grantRole} onValueChange={(v) => setGrantRole(v as AppRole)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {ASSIGNABLE.map((r) => <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => grantByEmail.mutate()} disabled={grantByEmail.isPending}>
            <ShieldCheck className="mr-2 h-4 w-4" /> Grant access
          </Button>
        </CardContent>
      </Card>

      <AdminInvitationsCard />

      <AdminInvitationAuditCard />

      <Card className="shadow-soft">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Layers className="h-4 w-4" /> Role presets
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PRESETS.map((p) => (
            <div key={p.key} className="rounded-lg border p-3">
              <div className="text-sm font-medium">{p.label}</div>
              <p className="mt-0.5 text-xs text-muted-foreground">{p.description}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {p.roles.map((r) => <Badge key={r} variant="outline" className="text-[11px]">{ROLE_LABELS[r]}</Badge>)}
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-3">
            Applying a preset from the table below grants every role in the bundle and clears the other console roles. Super admin and student access are never changed by a preset.
          </p>
        </CardContent>
      </Card>


      <Card className="shadow-soft">
        <CardHeader className="gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">All users ({rows.length})</CardTitle>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8 sm:w-64" placeholder="Search name, email, organisation" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Select value={groupFilter} onValueChange={setGroupFilter}>
              <SelectTrigger className="sm:w-56"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All user types</SelectItem>
                {GROUPS.map((g) => <SelectItem key={g.label} value={g.label}>{g.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {usersQ.isLoading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading users…</p>
          ) : rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No users match your filters.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Organisation</TableHead>
                  <TableHead>Current roles</TableHead>
                  <TableHead className="w-72">Assign access</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <div className="font-medium">{u.full_name || "—"}</div>
                      <div className="text-xs text-muted-foreground">{u.email}</div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {u.organization_name || "—"}
                      {u.role_requested && (
                        <div className="text-xs text-muted-foreground">requested: {u.role_requested}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1.5">
                        {u.roles.length === 0 && <span className="text-xs text-muted-foreground">No roles</span>}
                        {u.roles.map((r) => (
                          <Badge key={r} variant="secondary" className="gap-1">
                            {ROLE_LABELS[r]}
                            <button
                              type="button"
                              aria-label={`Remove ${ROLE_LABELS[r]}`}
                              className="rounded-full p-0.5 hover:bg-muted"
                              onClick={() => revoke.mutate({ userId: u.id, role: r })}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="space-y-2">
                      <Select value="" onValueChange={(v) => grant.mutate({ userId: u.id, role: v as AppRole })}>
                        <SelectTrigger><SelectValue placeholder="Assign role…" /></SelectTrigger>
                        <SelectContent>
                          {ASSIGNABLE.filter((r) => !u.roles.includes(r)).map((r) => (
                            <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <div className="flex flex-wrap gap-1">
                        {PRESETS.map((p) => {
                          const active =
                            p.roles.every((r) => u.roles.includes(r)) &&
                            !u.roles.some((r) => PRESET_MANAGED.includes(r) && !p.roles.includes(r));
                          return (
                            <Button
                              key={p.key}
                              size="sm"
                              variant={active ? "secondary" : "outline"}
                              className="h-7 px-2 text-xs"
                              title={p.description}
                              disabled={applyPreset.isPending}
                              onClick={() => applyPreset.mutate({ user: u, preset: p })}
                            >
                              {p.label}
                            </Button>
                          );
                        })}
                      </div>
                      {u.roles.includes("university_staff") && (
                        <div className="pt-2">
                          <Label className="text-xs text-muted-foreground">Institution scope</Label>
                          <Select
                            value={u.university_id ?? "none"}
                            onValueChange={(v) =>
                              setInstitution.mutate({ userId: u.id, universityId: v === "none" ? null : v })
                            }
                          >
                            <SelectTrigger className="mt-1 h-8 text-xs">
                              <SelectValue placeholder="No institution — no student access" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">No institution — no student access</SelectItem>
                              {(universitiesQ.data ?? []).map((uni) => (
                                <SelectItem key={uni.id} value={uni.id}>{uni.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    </TableCell>


                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
