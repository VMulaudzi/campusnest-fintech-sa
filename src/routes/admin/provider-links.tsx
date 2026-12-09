import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { invalidateAccessQueries, notifyAccessChanged } from "@/lib/access-events";
import { UnlinkReasonDialog, recordAccessRevocation } from "@/components/unlink-reason-dialog";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Building2, Link2, Link2Off, Star } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/provider-links")({
  head: () => ({
    meta: [
      { title: "Provider building links — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Link and unlink residences for each accommodation provider account and set their default building portal.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="users">
      <Page />
    </RequireModule>
  ),
});

type Provider = {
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
  contact_email: string | null;
};

const UNSET = "__none__";

function Page() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [pendingUnlink, setPendingUnlink] = useState<{
    buildingId: string;
    buildingName: string;
    providerId: string;
    providerLabel: string;
  } | null>(null);

  const revocationsQ = useQuery({
    queryKey: ["provider-links", "revocations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("provider_access_revocations")
        .select("id, accommodation_name, previous_owner_label, reason, actor_email, created_at")
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data ?? [];
    },
  });

  const providersQ = useQuery({
    queryKey: ["provider-links", "providers"],
    queryFn: async (): Promise<Provider[]> => {
      const { data: roleRows, error: rErr } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "accommodation_provider");
      if (rErr) throw rErr;
      const ids = Array.from(new Set((roleRows ?? []).map((r) => r.user_id)));
      if (ids.length === 0) return [];
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, full_name, organization_name, default_building_id")
        .in("id", ids);
      if (error) throw error;
      return ((data ?? []) as Provider[]).sort((a, b) =>
        (a.organization_name ?? a.email ?? "").localeCompare(b.organization_name ?? b.email ?? ""),
      );
    },
  });

  const buildingsQ = useQuery({
    queryKey: ["provider-links", "buildings"],
    queryFn: async (): Promise<Building[]> => {
      const { data, error } = await supabase
        .from("accommodations")
        .select("id, name, address, accreditation_status, owner_user_id, contact_email")
        .order("name");
      if (error) throw error;
      return (data ?? []) as Building[];
    },
  });

  const setOwner = useMutation({
    mutationFn: async ({
      buildingId,
      userId,
      reason,
      buildingName,
      previousOwnerUserId,
      previousOwnerLabel,
    }: {
      buildingId: string;
      userId: string | null;
      reason?: string;
      buildingName?: string;
      previousOwnerUserId?: string | null;
      previousOwnerLabel?: string | null;
    }) => {
      if (userId === null) {
        // Removing access always needs a recorded reason.
        await recordAccessRevocation({
          accommodationId: buildingId,
          accommodationName: buildingName ?? null,
          previousOwnerUserId: previousOwnerUserId ?? null,
          previousOwnerLabel: previousOwnerLabel ?? null,
          reason: reason ?? "",
        });
      }
      const { error } = await supabase
        .from("accommodations")
        .update({ owner_user_id: userId })
        .eq("id", buildingId);
      if (error) throw error;
      if (userId === null) {
        // Clear any default portal that pointed at this building.
        await supabase
          .from("profiles")
          .update({ default_building_id: null })
          .eq("default_building_id", buildingId);
      }
    },
    onSuccess: (_d, v) => {
      toast.success(v.userId ? "Building linked" : "Building unlinked");
      setPendingUnlink(null);
      invalidateAccessQueries(qc);
      void qc.invalidateQueries({ queryKey: ["provider-links", "revocations"] });
      notifyAccessChanged([v.userId, v.previousOwnerUserId]);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const setDefault = useMutation({
    mutationFn: async ({ userId, buildingId }: { userId: string; buildingId: string | null }) => {
      const { error } = await supabase
        .from("profiles")
        .update({ default_building_id: buildingId })
        .eq("id", userId);
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      toast.success("Default building portal updated");
      invalidateAccessQueries(qc);
      notifyAccessChanged([v.userId]);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const providers = providersQ.data ?? [];
  const buildings = useMemo(() => buildingsQ.data ?? [], [buildingsQ.data]);
  const unlinked = buildings.filter((b) => !b.owner_user_id);

  const filtered = providers.filter((p) => {
    const t = q.trim().toLowerCase();
    if (!t) return true;
    return [p.email, p.full_name, p.organization_name].some((v) =>
      (v ?? "").toLowerCase().includes(t),
    );
  });

  const loading = providersQ.isLoading || buildingsQ.isLoading;

  return (
    <div className="p-6">
      <PageHeader
        title="Provider building links"
        description="Link residences to provider accounts, unlink them, and choose which building portal each provider lands on."
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input
          placeholder="Search providers by name, company or email"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="max-w-sm"
        />
        <Badge variant="secondary">{providers.length} provider accounts</Badge>
        <Badge variant="outline">{unlinked.length} unlinked buildings</Badge>
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : providersQ.isError || buildingsQ.isError ? (
        <Card>
          <CardHeader>
            <CardTitle>Couldn't load provider links</CardTitle>
            <CardDescription>
              {((providersQ.error ?? buildingsQ.error) as Error | undefined)?.message}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              onClick={() => {
                void providersQ.refetch();
                void buildingsQ.refetch();
              }}
            >
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No provider accounts</CardTitle>
            <CardDescription>
              Accounts with the accommodation provider role appear here.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-4">
          {filtered.map((p) => {
            const mine = buildings.filter((b) => b.owner_user_id === p.id);
            const defaultOk = mine.some((b) => b.id === p.default_building_id);
            return (
              <Card key={p.id}>
                <CardHeader>
                  <CardTitle className="text-base">
                    {p.organization_name || p.full_name || p.email || "Provider"}
                  </CardTitle>
                  <CardDescription>{p.email}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <div className="mb-2 text-xs font-medium uppercase text-muted-foreground">
                      Linked buildings
                    </div>
                    {mine.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No buildings linked yet.</p>
                    ) : (
                      <ul className="divide-y rounded-md border">
                        {mine.map((b) => (
                          <li
                            key={b.id}
                            className="flex flex-wrap items-center justify-between gap-2 p-3"
                          >
                            <span className="flex items-center gap-2 text-sm">
                              <Building2 className="h-4 w-4 text-muted-foreground" />
                              {b.name}
                              {b.id === p.default_building_id ? (
                                <Badge className="gap-1">
                                  <Star className="h-3 w-3" /> Default portal
                                </Badge>
                              ) : null}
                              <Badge variant="outline">{b.accreditation_status ?? "—"}</Badge>
                            </span>
                            <span className="flex gap-2">
                              {b.id === p.default_building_id ? null : (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    setDefault.mutate({ userId: p.id, buildingId: b.id })
                                  }
                                >
                                  <Star className="mr-1 h-3.5 w-3.5" /> Make default
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setPendingUnlink({
                                    buildingId: b.id,
                                    buildingName: b.name,
                                    providerId: p.id,
                                    providerLabel:
                                      p.organization_name ??
                                      p.full_name ??
                                      p.email ??
                                      "This provider",
                                  })
                                }
                              >
                                <Link2Off className="mr-1 h-3.5 w-3.5" /> Unlink
                              </Button>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs uppercase text-muted-foreground">
                        Link a building
                      </span>
                      <Select
                        value={UNSET}
                        onValueChange={(v) => {
                          if (v !== UNSET) setOwner.mutate({ buildingId: v, userId: p.id });
                        }}
                      >
                        <SelectTrigger className="w-[260px]">
                          <SelectValue placeholder="Choose a building" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={UNSET}>Choose a building…</SelectItem>
                          {buildings
                            .filter((b) => b.owner_user_id !== p.id)
                            .map((b) => (
                              <SelectItem key={b.id} value={b.id}>
                                {b.name}
                                {b.owner_user_id ? " (linked elsewhere)" : ""}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                      <Link2 className="h-4 w-4 text-muted-foreground" />
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs uppercase text-muted-foreground">
                        Default portal
                      </span>
                      <Select
                        value={defaultOk ? (p.default_building_id as string) : UNSET}
                        onValueChange={(v) =>
                          setDefault.mutate({ userId: p.id, buildingId: v === UNSET ? null : v })
                        }
                      >
                        <SelectTrigger className="w-[240px]">
                          <SelectValue placeholder="All my buildings" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={UNSET}>All my buildings</SelectItem>
                          {mine.map((b) => (
                            <SelectItem key={b.id} value={b.id}>
                              {b.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Recorded unlink reasons</CardTitle>
          <CardDescription>
            Every removal of provider access is stored with a written reason for later review.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {revocationsQ.isLoading ? (
            <Skeleton className="h-16 w-full" />
          ) : (revocationsQ.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No provider access has been removed yet.
            </p>
          ) : (
            <ul className="divide-y rounded-md border">
              {(revocationsQ.data ?? []).map((r) => (
                <li key={r.id} className="space-y-1 p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Building2 className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium">{r.accommodation_name ?? "Residence"}</span>
                    <Badge variant="outline">{r.previous_owner_label ?? "Previous provider"}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {new Date(r.created_at as string).toLocaleString()}
                      {r.actor_email ? ` · by ${r.actor_email}` : ""}
                    </span>
                  </div>
                  <p className="text-muted-foreground">{r.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <UnlinkReasonDialog
        open={!!pendingUnlink}
        onOpenChange={(v) => !v && setPendingUnlink(null)}
        accommodationName={pendingUnlink?.buildingName ?? ""}
        providerLabel={pendingUnlink?.providerLabel ?? null}
        busy={setOwner.isPending}
        onConfirm={(reason) =>
          pendingUnlink &&
          setOwner.mutate({
            buildingId: pendingUnlink.buildingId,
            userId: null,
            reason,
            buildingName: pendingUnlink.buildingName,
            previousOwnerUserId: pendingUnlink.providerId,
            previousOwnerLabel: pendingUnlink.providerLabel,
          })
        }
      />
    </div>
  );
}
