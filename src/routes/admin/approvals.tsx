import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { approveProviderApplication } from "@/lib/provider-quotation.functions";
import { PARTNER_KIND_LABELS, VERIFICATION_STATUS_LABELS } from "@/lib/partner-verification";
import type { PartnerVerification } from "@/lib/partner-verification";

export const Route = createFileRoute("/admin/approvals")({
  head: () => ({
    meta: [
      { title: "Application approvals — Grow-Link Admin" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

type ProviderApp = {
  id: string;
  company_name: string;
  property_name: string;
  contact_person: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  city: string | null;
  province: string | null;
  total_rooms: number | null;
  status: string;
  created_at: string;
};

function Page() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const approveProvider = useServerFn(approveProviderApplication);

  const apps = useQuery({
    queryKey: ["approvals_provider_apps"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("provider_applications")
        .select("*")
        .in("status", ["submitted", "under_review"])
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ProviderApp[];
    },
  });

  const partners = useQuery({
    queryKey: ["approvals_partner_verifications"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("partner_verifications")
        .select("*")
        .in("status", ["pending", "under_review", "more_info"])
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as PartnerVerification[];
    },
  });

  const decideApp = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) => {
      if (approve) {
        await approveProvider({ data: { applicationId: id } });
        return;
      }
      const { error } = await supabase
        .from("provider_applications")
        .update({ status: "rejected", reviewed_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      toast.success(v.approve ? "Application approved" : "Application declined");
      qc.invalidateQueries({ queryKey: ["approvals_provider_apps"] });
    },
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => setBusy(null),
  });

  const decidePartner = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) => {
      const { error } = await supabase
        .from("partner_verifications")
        .update({ status: approve ? "approved" : "rejected", reviewed_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      toast.success(v.approve ? "Partner approved — their console is now unlocked" : "Partner declined");
      qc.invalidateQueries({ queryKey: ["approvals_partner_verifications"] });
    },
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => setBusy(null),
  });

  return (
    <div>
      <PageHeader
        title="Application approvals"
        description="One place to approve everyone waiting on you: property owners applying to list a residence, and partner accounts (providers and funders) waiting for their console to unlock."
      />

      <Card className="mb-6">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">
            Provider applications awaiting review ({apps.data?.length ?? 0})
          </CardTitle>
          <Button asChild variant="outline" size="sm">
            <Link to="/admin/provider-applications">Full list &amp; quotations</Link>
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {apps.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (apps.data?.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing awaiting review. 🎉</p>
          ) : (
            apps.data!.map((a) => (
              <div key={a.id} className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="font-medium">{a.property_name}</div>
                  <div className="text-xs text-muted-foreground">
                    {a.company_name} · {[a.city, a.province].filter(Boolean).join(", ") || "—"} · {a.total_rooms ?? "—"} rooms
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {a.contact_person ?? "—"} · {a.contact_email ?? a.contact_phone ?? "no contact"}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge className="bg-info-soft text-info">{a.status.replace("_", " ")}</Badge>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy === a.id}
                    onClick={() => { setBusy(a.id); decideApp.mutate({ id: a.id, approve: false }); }}
                  >
                    Decline
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy === a.id}
                    onClick={() => { setBusy(a.id); decideApp.mutate({ id: a.id, approve: true }); }}
                  >
                    {busy === a.id ? "Working…" : "Approve"}
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">
            Partner accounts awaiting verification ({partners.data?.length ?? 0})
          </CardTitle>
          <Button asChild variant="outline" size="sm">
            <Link to="/admin/partner-verifications">Full list</Link>
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {partners.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (partners.data?.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing awaiting verification.</p>
          ) : (
            partners.data!.map((p) => (
              <div key={p.id} className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="font-medium">{p.organization_name}</div>
                  <div className="text-xs text-muted-foreground">
                    {PARTNER_KIND_LABELS[p.partner_kind]} · {p.contact_person ?? "—"} · {p.contact_email ?? p.contact_phone ?? "no contact"}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge className="bg-warning-soft text-warning">{VERIFICATION_STATUS_LABELS[p.status]}</Badge>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy === p.id}
                    onClick={() => { setBusy(p.id); decidePartner.mutate({ id: p.id, approve: false }); }}
                  >
                    Decline
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy === p.id}
                    onClick={() => { setBusy(p.id); decidePartner.mutate({ id: p.id, approve: true }); }}
                  >
                    {busy === p.id ? "Working…" : "Approve"}
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
