import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Heart, HeartOff, Search, Star } from "lucide-react";
import { ContractorRatingBadge, useContractorReviews } from "@/components/contractor-reviews";

type Provider = {
  id: string;
  name: string;
  trade: string | null;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  hourly_rate: number | null;
  service_areas: string | null;
  about: string | null;
  owner_user_id: string | null;
  registration_status: string;
  is_directory_listed: boolean;
};

/**
 * Landlord-facing directory: approved providers anyone can use, plus the
 * landlord's own preferred list (their own contractors are always preferred).
 */
export function ProviderDirectoryCard() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const reviewsQ = useContractorReviews();

  const me = useQuery({
    queryKey: ["auth-uid"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });

  const directory = useQuery({
    queryKey: ["provider-directory"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("service_providers")
        .select(
          "id, name, trade, contact_person, email, phone, hourly_rate, service_areas, about, owner_user_id, registration_status, is_directory_listed",
        )
        .eq("registration_status", "approved")
        .order("name");
      if (error) throw error;
      return (data ?? []) as Provider[];
    },
  });

  const preferred = useQuery({
    queryKey: ["provider-preferences"],
    queryFn: async () => {
      const { data, error } = await supabase.from("provider_preferences").select("id, provider_id");
      if (error) throw error;
      return data ?? [];
    },
  });

  const preferredIds = useMemo(
    () => new Set((preferred.data ?? []).map((p) => p.provider_id)),
    [preferred.data],
  );

  const toggle = useMutation({
    mutationFn: async (provider: Provider) => {
      const existing = (preferred.data ?? []).find((p) => p.provider_id === provider.id);
      if (existing) {
        const { error } = await supabase
          .from("provider_preferences")
          .delete()
          .eq("id", existing.id);
        if (error) throw error;
        return "removed" as const;
      }
      const uid = me.data;
      if (!uid) throw new Error("Sign in again to change your preferred providers.");
      const { error } = await supabase
        .from("provider_preferences")
        .insert({ provider_id: provider.id, owner_user_id: uid });
      if (error) throw error;
      return "added" as const;
    },
    onSuccess: (result) => {
      void qc.invalidateQueries({ queryKey: ["provider-preferences"] });
      toast.success(
        result === "added" ? "Added to your preferred providers" : "Removed from your list",
      );
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = (directory.data ?? []).filter((p) =>
      !needle
        ? true
        : [p.name, p.trade, p.service_areas, p.contact_person]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(needle),
    );
    // Preferred first, then mine, then the rest.
    return list.sort((a, b) => {
      const score = (p: Provider) =>
        preferredIds.has(p.id) ? 0 : p.owner_user_id === me.data ? 1 : 2;
      return score(a) - score(b) || a.name.localeCompare(b.name);
    });
  }, [directory.data, q, preferredIds, me.data]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Star className="h-4 w-4 text-primary" /> Provider directory & my preferred list
        </CardTitle>
        <CardDescription>
          Approved contractors you can use across your residences. Mark the ones you prefer — they
          appear first when you assign a maintenance job.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="relative max-w-sm">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search name, trade or area…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {directory.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading providers…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No approved providers yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {rows.map((p) => {
              const isPreferred = preferredIds.has(p.id);
              return (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{p.name}</span>
                      {p.trade ? <Badge variant="outline">{p.trade}</Badge> : null}
                      <ContractorRatingBadge
                        name={p.name}
                        list={(reviewsQ.data ?? []).filter((r) => r.provider_id === p.id)}
                      />
                      {isPreferred ? <Badge>Preferred</Badge> : null}
                      {p.owner_user_id === me.data ? <Badge variant="outline">Mine</Badge> : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {[p.contact_person, p.phone, p.email, p.service_areas]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </p>
                  </div>
                  <Button
                    variant={isPreferred ? "outline" : "default"}
                    size="sm"
                    disabled={toggle.isPending}
                    onClick={() => toggle.mutate(p)}
                  >
                    {isPreferred ? (
                      <>
                        <HeartOff className="mr-1.5 h-4 w-4" /> Remove
                      </>
                    ) : (
                      <>
                        <Heart className="mr-1.5 h-4 w-4" /> Prefer
                      </>
                    )}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Review queue for contractors waiting for approval.
 * scope "platform": contractors who applied online, approved by Grow-Link staff.
 * scope "own": contractors a landlord added themselves, approved by that landlord.
 */
export function ProviderRegistrationsCard({ scope = "platform" }: { scope?: "platform" | "own" }) {
  const qc = useQueryClient();
  const me = useQuery({
    queryKey: ["auth-uid"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });
  const pending = useQuery({
    queryKey: ["provider-registrations", scope, me.data ?? null],
    enabled: scope === "platform" || Boolean(me.data),
    queryFn: async () => {
      const base = supabase
        .from("service_providers")
        .select(
          "id, name, trade, contact_person, email, phone, hourly_rate, service_areas, about, owner_user_id, registration_status, is_directory_listed",
        )
        .eq("registration_status", "pending");
      const { data, error } =
        scope === "own"
          ? await base.eq("owner_user_id", me.data!).order("created_at", { ascending: false })
          : await base.is("owner_user_id", null).order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Provider[];
    },
  });

  const decide = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) => {
      const { error } = await supabase
        .from("service_providers")
        .update({
          registration_status: approve ? "approved" : "declined",
          is_active: approve,
          // Only Grow-Link staff list a contractor publicly; a landlord's own
          // contractor stays private to their residences.
          is_directory_listed: scope === "platform" ? approve : false,
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["provider-registrations"] });
      void qc.invalidateQueries({ queryKey: ["service-provider-applications"] });
      void qc.invalidateQueries({ queryKey: ["provider-directory"] });
      toast.success("Registration updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = pending.data ?? [];
  if (!pending.isLoading && rows.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {scope === "own" ? "My contractors waiting for approval" : "New provider registrations"}
        </CardTitle>
        <CardDescription>
          {scope === "own"
            ? "Contractors you added yourself. Approve them to start booking them for jobs at your residences."
            : "Contractors who applied online. Only Grow-Link staff approve these."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border rounded-md border border-border">
          {rows.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{p.name}</span>
                  {p.trade ? <Badge variant="outline">{p.trade}</Badge> : null}
                </div>
                <p className="text-xs text-muted-foreground">
                  {[p.contact_person, p.phone, p.email, p.service_areas]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </p>
                {p.about ? (
                  <p className="mt-1 max-w-xl text-xs text-muted-foreground">{p.about}</p>
                ) : null}
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: p.id, approve: true })}
                >
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: p.id, approve: false })}
                >
                  Decline
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
