import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Link2, Link2Off, Loader2, UserCheck } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { invalidateAccessQueries, notifyAccessChanged } from "@/lib/access-events";
import { UnlinkReasonDialog, recordAccessRevocation } from "@/components/unlink-reason-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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
  verification: string | null;
};

const labelOf = (a: Account) => a.organization_name || a.full_name || a.email || "Account";

/** Providers must hold the role AND have an approved (active) partner verification. */
function eligibility(a: Account): { ok: boolean; reason: string | null } {
  if (!a.isProvider) return { ok: false, reason: "No accommodation provider role" };
  if (a.verification !== "approved") {
    return {
      ok: false,
      reason:
        a.verification === null
          ? "Provider not active — no verification on file"
          : `Provider not active — verification ${a.verification.replace(/_/g, " ")}`,
    };
  }
  return { ok: true, reason: null };
}

/**
 * Quick "Link to provider" action for a single residence: grants an approved,
 * active accommodation provider ownership of this building without leaving the
 * residence page.
 */
export function LinkProviderDialog({
  accommodationId,
  accommodationName,
  ownerUserId,
}: {
  accommodationId: string;
  accommodationName: string;
  ownerUserId: string | null;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [unlinkOpen, setUnlinkOpen] = useState(false);

  const accountsQ = useQuery({
    enabled: open,
    queryKey: ["link-provider", "accounts"],
    queryFn: async (): Promise<Account[]> => {
      const [
        { data: profiles, error: pErr },
        { data: roles, error: rErr },
        { data: vers, error: vErr },
      ] = await Promise.all([
        supabase.from("profiles").select("id, email, full_name, organization_name").order("email"),
        supabase.from("user_roles").select("user_id, role").eq("role", "accommodation_provider"),
        supabase
          .from("partner_verifications")
          .select("user_id, status, updated_at")
          .eq("partner_kind", "accommodation_provider")
          .order("updated_at", { ascending: false }),
      ]);
      if (pErr) throw pErr;
      if (rErr) throw rErr;
      if (vErr) throw vErr;
      const providerIds = new Set((roles ?? []).map((r) => r.user_id as string));
      const statusByUser = new Map<string, string>();
      for (const v of vers ?? []) {
        const uid = v.user_id as string;
        if (!statusByUser.has(uid)) statusByUser.set(uid, v.status as string);
      }
      return (profiles ?? [])
        .map((p) => ({
          id: p.id as string,
          email: p.email as string | null,
          full_name: p.full_name as string | null,
          organization_name: p.organization_name as string | null,
          isProvider: providerIds.has(p.id as string),
          verification: statusByUser.get(p.id as string) ?? null,
        }))
        .sort(
          (a, z) =>
            Number(eligibility(z).ok) - Number(eligibility(a).ok) ||
            labelOf(a).localeCompare(labelOf(z)),
        );
    },
  });

  const accounts = useMemo(() => accountsQ.data ?? [], [accountsQ.data]);
  const owner = useMemo(
    () => accounts.find((a) => a.id === ownerUserId) ?? null,
    [accounts, ownerUserId],
  );

  const filtered = accounts.filter((a) => {
    const t = search.trim().toLowerCase();
    if (!t) return true;
    return [a.email, a.full_name, a.organization_name].some((v) =>
      (v ?? "").toLowerCase().includes(t),
    );
  });

  const invalidate = (affected: (string | null | undefined)[] = []) => {
    void qc.invalidateQueries({ queryKey: ["building-detail", accommodationId] });
    invalidateAccessQueries(qc);
    // Push the change to the affected provider's open session(s).
    notifyAccessChanged([...affected, ownerUserId]);
  };

  const link = useMutation({
    mutationFn: async (userId: string) => {
      const account = accounts.find((a) => a.id === userId);
      if (!account) throw new Error("Pick an account first");

      // Re-check eligibility against live data before granting access.
      const [{ data: role, error: rErr }, { data: ver, error: vErr }] = await Promise.all([
        supabase
          .from("user_roles")
          .select("user_id")
          .eq("user_id", userId)
          .eq("role", "accommodation_provider")
          .maybeSingle(),
        supabase
          .from("partner_verifications")
          .select("status")
          .eq("user_id", userId)
          .eq("partner_kind", "accommodation_provider")
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (rErr) throw rErr;
      if (vErr) throw vErr;

      const live: Account = {
        ...account,
        isProvider: Boolean(role),
        verification: (ver?.status as string) ?? null,
      };
      const check = eligibility(live);
      if (!check.ok) throw new Error(`${labelOf(account)} can't be linked: ${check.reason}`);

      const { error } = await supabase
        .from("accommodations")
        .update({ owner_user_id: userId })
        .eq("id", accommodationId);
      if (error) throw error;
      return account;
    },
    onSuccess: (account) => {
      toast.success(`${accommodationName} is now linked to ${labelOf(account)}`);
      setOpen(false);
      setPicked(null);
      invalidate([account.id]);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const unlink = useMutation({
    mutationFn: async (reason: string) => {
      // Reason first: the audit record must exist before access is removed.
      await recordAccessRevocation({
        accommodationId,
        accommodationName,
        previousOwnerUserId: ownerUserId,
        previousOwnerLabel: owner ? labelOf(owner) : null,
        reason,
      });
      const { error } = await supabase
        .from("accommodations")
        .update({ owner_user_id: null })
        .eq("id", accommodationId);
      if (error) throw error;
      await supabase
        .from("profiles")
        .update({ default_building_id: null })
        .eq("default_building_id", accommodationId);
    },
    onSuccess: () => {
      toast.success(`Provider access removed from ${accommodationName}`);
      setUnlinkOpen(false);
      setOpen(false);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const busy = link.isPending || unlink.isPending;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="shrink-0 self-start gap-2">
          <Link2 className="h-4 w-4" /> Link to provider
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Link {accommodationName} to a provider</DialogTitle>
          <DialogDescription>
            Only accounts with the accommodation provider role and an approved (active) partner
            verification can be linked. Others are shown but cannot be selected.
          </DialogDescription>
        </DialogHeader>

        {ownerUserId ? (
          <p className="flex items-center gap-2 rounded-md border bg-muted/40 p-3 text-sm">
            <UserCheck className="h-4 w-4 text-muted-foreground" />
            Currently linked to{" "}
            <span className="font-medium">
              {owner ? labelOf(owner) : accountsQ.isLoading ? "…" : "another account"}
            </span>
          </p>
        ) : (
          <p className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
            No provider is linked to this residence yet.
          </p>
        )}

        <Input
          placeholder="Search by name, organisation or email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search accounts"
        />

        <ul className="max-h-72 divide-y overflow-auto rounded-md border">
          {accountsQ.isLoading ? (
            <li className="flex justify-center p-6">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </li>
          ) : accountsQ.isError ? (
            <li className="p-3 text-sm text-destructive">
              Could not load accounts. Please try again.
            </li>
          ) : filtered.length === 0 ? (
            <li className="p-3 text-sm text-muted-foreground">No matching accounts.</li>
          ) : (
            filtered.map((a) => {
              const check = eligibility(a);
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    disabled={!check.ok}
                    title={check.reason ?? undefined}
                    onClick={() => setPicked(a.id)}
                    className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent ${
                      a.id === picked ? "bg-muted font-medium" : ""
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{labelOf(a)}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {check.ok ? a.email : check.reason}
                      </span>
                    </span>
                    {a.id === ownerUserId ? <Badge variant="secondary">Linked</Badge> : null}
                    {check.ok ? (
                      <Badge variant="outline">Active provider</Badge>
                    ) : (
                      <Badge variant="destructive">Not eligible</Badge>
                    )}
                  </button>
                </li>
              );
            })
          )}
        </ul>

        <DialogFooter className="gap-2 sm:justify-between">
          {ownerUserId ? (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => setUnlinkOpen(true)}
              className="gap-2"
            >
              <Link2Off className="h-4 w-4" /> Unlink current provider
            </Button>
          ) : (
            <span />
          )}
          <Button
            disabled={
              !picked ||
              picked === ownerUserId ||
              busy ||
              !eligibility(
                accounts.find((a) => a.id === picked) ??
                  ({ isProvider: false, verification: null } as Account),
              ).ok
            }
            onClick={() => picked && link.mutate(picked)}
          >
            {link.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Grant access
          </Button>
        </DialogFooter>
      </DialogContent>

      <UnlinkReasonDialog
        open={unlinkOpen}
        onOpenChange={setUnlinkOpen}
        accommodationName={accommodationName}
        providerLabel={owner ? labelOf(owner) : null}
        busy={unlink.isPending}
        onConfirm={(reason) => unlink.mutate(reason)}
      />
    </Dialog>
  );
}
