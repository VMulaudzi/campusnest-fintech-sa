import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Link2, Loader2, RefreshCw } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { invalidateAccessQueries, notifyAccessChanged } from "@/lib/access-events";
import type { MyBuildingsResult } from "@/lib/my-buildings";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type Account = {
  id: string;
  email: string | null;
  full_name: string | null;
  organization_name: string | null;
  isProvider: boolean;
};

type Building = {
  id: string;
  name: string;
  address: string | null;
  owner_user_id: string | null;
  contact_email: string | null;
};

const labelOf = (a: Account) => a.organization_name || a.full_name || a.email || "Account";

/**
 * Helper strip on the residence dashboard: re-run the access check with clear
 * feedback, and fix missing owner links without leaving the page.
 *  - Portfolio admins get a full link workflow (account → buildings).
 *  - Providers get a self-claim of residences listed under their contact email,
 *    with a copyable request to send an admin when the rules block the claim.
 */
export function ProviderAccessHelper({
  result,
  onRefresh,
}: {
  result: MyBuildingsResult | undefined;
  onRefresh: () => Promise<unknown> | void;
}) {
  const [rechecking, setRechecking] = useState(false);
  const d = result?.diagnostics;
  const count = result?.buildings.length ?? 0;

  const recheck = async () => {
    setRechecking(true);
    try {
      await onRefresh();
      toast.success(
        count > 0
          ? `Access re-checked — ${count} building${count === 1 ? "" : "s"} available.`
          : "Access re-checked — still no buildings linked to your account.",
      );
    } finally {
      setRechecking(false);
    }
  };

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        onClick={() => void recheck()}
        disabled={rechecking}
        className="gap-2"
      >
        {rechecking ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <RefreshCw className="h-4 w-4" />
        )}
        Request access re-check
      </Button>
      <LinkBuildingsDialog result={result} />
      {d && !result?.seesAll && d.emailMatchedCount > 0 ? (
        <Badge variant="secondary">
          {d.emailMatchedCount} email-only match{d.emailMatchedCount === 1 ? "" : "es"}
        </Badge>
      ) : null}
    </div>
  );
}

function LinkBuildingsDialog({ result }: { result: MyBuildingsResult | undefined }) {
  const qc = useQueryClient();
  const isAdmin = !!result?.seesAll;
  const uid = result?.diagnostics.userId ?? null;
  const email = result?.diagnostics.email ?? null;

  const [open, setOpen] = useState(false);
  const [accountQ, setAccountQ] = useState("");
  const [buildingQ, setBuildingQ] = useState("");
  const [granteeId, setGranteeId] = useState<string | null>(isAdmin ? null : uid);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const accountsQ = useQuery({
    enabled: open && isAdmin,
    queryKey: ["provider-access-helper", "accounts"],
    queryFn: async (): Promise<Account[]> => {
      const [{ data: profiles, error: pErr }, { data: roles, error: rErr }] = await Promise.all([
        supabase.from("profiles").select("id, email, full_name, organization_name").order("email"),
        supabase.from("user_roles").select("user_id, role").eq("role", "accommodation_provider"),
      ]);
      if (pErr) throw pErr;
      if (rErr) throw rErr;
      const providerIds = new Set((roles ?? []).map((r) => r.user_id as string));
      return (profiles ?? [])
        .map((p) => ({
          id: p.id as string,
          email: p.email as string | null,
          full_name: p.full_name as string | null,
          organization_name: p.organization_name as string | null,
          isProvider: providerIds.has(p.id as string),
        }))
        .sort(
          (a, z) =>
            Number(z.isProvider) - Number(a.isProvider) || labelOf(a).localeCompare(labelOf(z)),
        );
    },
  });

  const buildingsQ = useQuery({
    enabled: open,
    queryKey: ["provider-access-helper", "buildings", isAdmin, email],
    queryFn: async (): Promise<Building[]> => {
      const base = supabase
        .from("accommodations")
        .select("id, name, address, owner_user_id, contact_email");
      const { data, error } = isAdmin
        ? await base.order("name")
        : await base
            .or(
              email
                ? `owner_user_id.eq.${uid},contact_email.eq.${email}`
                : `owner_user_id.eq.${uid}`,
            )
            .order("name");
      if (error) throw error;
      return (data ?? []) as Building[];
    },
  });

  const buildings = useMemo(() => buildingsQ.data ?? [], [buildingsQ.data]);
  const accounts = accountsQ.data ?? [];

  const filteredBuildings = buildings.filter((b) => {
    const t = buildingQ.trim().toLowerCase();
    if (!t) return true;
    return [b.name, b.address].some((v) => (v ?? "").toLowerCase().includes(t));
  });

  const filteredAccounts = accounts.filter((a) => {
    const t = accountQ.trim().toLowerCase();
    if (!t) return true;
    return [a.email, a.full_name, a.organization_name].some((v) =>
      (v ?? "").toLowerCase().includes(t),
    );
  });

  const unlinkedForMe = buildings.filter((b) => b.owner_user_id !== (granteeId ?? uid));

  const link = useMutation({
    mutationFn: async () => {
      const target = granteeId ?? uid;
      if (!target) throw new Error("Pick an account first");
      const ids = [...picked];
      if (ids.length === 0) throw new Error("Pick at least one residence");
      if (isAdmin) {
        const account = accounts.find((a) => a.id === target);
        if (account && !account.isProvider) {
          const { error: rErr } = await supabase
            .from("user_roles")
            .insert({ user_id: target, role: "accommodation_provider" });
          if (rErr) throw rErr;
        }
      }
      const { error } = await supabase
        .from("accommodations")
        .update({ owner_user_id: target })
        .in("id", ids);
      if (error) throw error;
      return { n: ids.length, target };
    },
    onSuccess: ({ n, target }) => {
      toast.success(`${n} residence${n === 1 ? "" : "s"} linked`);
      setPicked(new Set());
      setOpen(false);
      invalidateAccessQueries(qc);
      notifyAccessChanged([target]);
    },

    onError: (e: Error) =>
      toast.error(
        isAdmin
          ? e.message
          : "Your account can't link these residences itself — copy the request below and send it to your Grow-Link admin.",
      ),
  });

  const requestText = `Please link the following residences to my Grow-Link account (${email ?? "my email"}, user ID ${uid ?? "unknown"}):\n${
    [...picked]
      .map((id) => buildings.find((b) => b.id === id)?.name ?? id)
      .map((n) => `• ${n}`)
      .join("\n") || "• (all residences listed under my contact email)"
  }`;

  const copyRequest = async () => {
    try {
      await navigator.clipboard.writeText(requestText);
      toast.success("Request copied — paste it to your admin.");
    } catch {
      toast.error("Couldn't copy. Select the text manually and send it to your admin.");
    }
  };

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-2">
          <Link2 className="h-4 w-4" /> Link buildings
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Link buildings</DialogTitle>
          <DialogDescription>
            {isAdmin
              ? "Pick an account, then the residences it should manage. Missing provider roles are added automatically."
              : "Select the residences that belong to you. If the rules block a direct claim, copy the request and send it to your admin."}
          </DialogDescription>
        </DialogHeader>

        <div className={isAdmin ? "grid gap-4 sm:grid-cols-2" : ""}>
          {isAdmin ? (
            <div className="space-y-2">
              <p className="text-sm font-medium">1 · Account</p>
              <Input
                placeholder="Search accounts"
                value={accountQ}
                onChange={(e) => setAccountQ(e.target.value)}
                aria-label="Search accounts"
              />
              <ul className="max-h-60 divide-y overflow-auto rounded-md border">
                {accountsQ.isLoading ? (
                  <li className="flex justify-center p-6">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </li>
                ) : filteredAccounts.length === 0 ? (
                  <li className="p-3 text-sm text-muted-foreground">No matching accounts.</li>
                ) : (
                  filteredAccounts.map((a) => (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() => setGranteeId(a.id)}
                        className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted ${
                          a.id === granteeId ? "bg-muted font-medium" : ""
                        }`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{labelOf(a)}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {a.email}
                          </span>
                        </span>
                        {a.isProvider ? <Badge variant="outline">Provider</Badge> : null}
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </div>
          ) : null}

          <div className="space-y-2">
            <p className="text-sm font-medium">{isAdmin ? "2 · Residences" : "Residences"}</p>
            <div className="flex items-center gap-2">
              <Input
                placeholder="Search residences"
                value={buildingQ}
                onChange={(e) => setBuildingQ(e.target.value)}
                aria-label="Search residences"
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPicked(new Set(unlinkedForMe.map((b) => b.id)))}
              >
                Select unlinked
              </Button>
            </div>
            <ul className="max-h-60 divide-y overflow-auto rounded-md border">
              {buildingsQ.isLoading ? (
                <li className="flex justify-center p-6">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </li>
              ) : filteredBuildings.length === 0 ? (
                <li className="p-3 text-sm text-muted-foreground">No residences found.</li>
              ) : (
                filteredBuildings.map((b) => (
                  <li key={b.id} className="flex items-center gap-3 p-3">
                    <Checkbox
                      checked={picked.has(b.id)}
                      onCheckedChange={() => toggle(b.id)}
                      aria-label={`Select ${b.name}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{b.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {b.address ?? "No address"}
                      </span>
                    </span>
                    {b.owner_user_id ? (
                      <Badge
                        variant={b.owner_user_id === (granteeId ?? uid) ? "default" : "secondary"}
                      >
                        {b.owner_user_id === (granteeId ?? uid) ? "Linked" : "Linked elsewhere"}
                      </Badge>
                    ) : (
                      <Badge variant="outline">Unlinked</Badge>
                    )}
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {!isAdmin ? (
              <Button variant="ghost" onClick={() => void copyRequest()} className="gap-2">
                <Copy className="h-4 w-4" /> Copy request for admin
              </Button>
            ) : null}
            <Button variant="ghost" asChild>
              <Link to="/admin/building-access">Open full access screen</Link>
            </Button>
          </div>
          <Button
            disabled={picked.size === 0 || link.isPending || (isAdmin && !granteeId)}
            onClick={() => link.mutate()}
          >
            {link.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Link {picked.size || ""} residence{picked.size === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
