import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ExternalLink, ClipboardCheck, Inbox, Loader2, ReceiptText, ShieldCheck } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateSA } from "@/lib/dates";
import { useCan } from "@/lib/rbac";

export const Route = createFileRoute("/admin/action-centre")({
  head: () => ({
    meta: [
      { title: "Action centre — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Everything waiting on a Grow-Link staff decision: provider applications, partner verification requests and payment approvals, with a link straight to each item.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="dashboard">
      <Page />
    </RequireModule>
  ),
});

const money = (v: number | null | undefined) =>
  `R ${Number(v ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_LABEL: Record<string, string> = {
  submitted: "Submitted",
  under_review: "Under review",
  pending: "Pending",
  more_info: "More info needed",
};

function statusLabel(v: string) {
  return STATUS_LABEL[v] ?? v.replace(/_/g, " ");
}

type Waiting = {
  providerApps: Array<{ id: string; company_name: string; property_name: string; city: string | null; status: string; created_at: string }>;
  verifications: Array<{ id: string; organization_name: string; partner_kind: string; status: string; created_at: string }>;
  paymentRequests: Array<{ id: string; reference: string; title: string; total: number | null; status: string; requested_at: string | null; created_at: string }>;
  payoutApprovals: Array<{ id: string; amount: number | null; purpose: string | null; status: string; created_at: string }>;
};

function Page() {
  const { canView } = useCan();
  const seeProviders = canView("provider_applications");
  const seeVerifications = canView("partner_verifications");
  const seePayments = canView("payment_requests");

  const q = useQuery({
    queryKey: ["admin-action-centre", seeProviders, seeVerifications, seePayments],
    queryFn: async (): Promise<Waiting> => {
      const [apps, vers, reqs, payouts] = await Promise.all([
        seeProviders
          ? supabase
              .from("provider_applications")
              .select("id, company_name, property_name, city, status, created_at")
              .in("status", ["submitted", "under_review"])
              .order("created_at", { ascending: true })
              .limit(25)
          : Promise.resolve({ data: [] }),
        seeVerifications
          ? supabase
              .from("partner_verifications")
              .select("id, organization_name, partner_kind, status, created_at")
              .in("status", ["pending", "under_review", "more_info"])
              .order("created_at", { ascending: true })
              .limit(25)
          : Promise.resolve({ data: [] }),
        seePayments
          ? supabase
              .from("payment_requests")
              .select("id, reference, title, total, status, requested_at, created_at")
              .eq("status", "submitted")
              .order("created_at", { ascending: true })
              .limit(25)
          : Promise.resolve({ data: [] }),
        seePayments
          ? supabase
              .from("pay_payout_approvals")
              .select("id, amount, purpose, status, created_at")
              .eq("status", "pending")
              .order("created_at", { ascending: true })
              .limit(25)
          : Promise.resolve({ data: [] }),
      ]);
      return {
        providerApps: (apps.data ?? []) as Waiting["providerApps"],
        verifications: (vers.data ?? []) as Waiting["verifications"],
        paymentRequests: (reqs.data ?? []) as Waiting["paymentRequests"],
        payoutApprovals: (payouts.data ?? []) as Waiting["payoutApprovals"],
      };
    },
  });

  const d = q.data;
  const total =
    (d?.providerApps.length ?? 0) +
    (d?.verifications.length ?? 0) +
    (d?.paymentRequests.length ?? 0) +
    (d?.payoutApprovals.length ?? 0);

  return (
    <div>
      <PageHeader
        title="Action centre"
        description="Everything waiting on your decision — provider applications, partner verification requests and payments to approve — in one place."
      />

      {q.isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="space-y-6">
          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 p-4">
              <Inbox className="h-5 w-5 text-muted-foreground" aria-hidden />
              <span className="text-sm">
                {total === 0 ? "Nothing is waiting on you right now." : `${total} item${total === 1 ? "" : "s"} waiting on you.`}
              </span>
            </CardContent>
          </Card>

          {seeProviders && (
            <Card>
              <CardHeader className="flex-row items-start justify-between space-y-0 gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ClipboardCheck className="h-4 w-4" aria-hidden /> Provider applications
                    <Badge variant="secondary">{d?.providerApps.length ?? 0}</Badge>
                  </CardTitle>
                  <CardDescription>New residences applying to join Grow-Link.</CardDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="ghost">
                    <Link to="/providers/portal" target="_blank" rel="noreferrer">
                      Contractor Portal <ExternalLink className="ml-1 h-4 w-4" aria-hidden />
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link to="/admin/provider-applications">
                      Open <ArrowRight className="ml-1 h-4 w-4" aria-hidden />
                    </Link>
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {d?.providerApps.length ? (
                  <ul className="divide-y text-sm">
                    {d.providerApps.map((a) => (
                      <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <div>
                          <div className="font-medium">
                            {a.company_name} — {a.property_name}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {a.city ? `${a.city} · ` : ""}Received {formatDateSA(a.created_at)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary" className="capitalize">{statusLabel(a.status)}</Badge>
                          <Button asChild size="sm" variant="ghost">
                            <Link to="/admin/provider-applications">Review</Link>
                          </Button>
                          <Button asChild size="sm" variant="ghost" title="Open the provider console this applicant will use">
                            <Link to="/providers/portal" target="_blank" rel="noreferrer">
                              Console <ExternalLink className="ml-1 h-4 w-4" aria-hidden />
                            </Link>
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No applications waiting.</p>
                )}
              </CardContent>
            </Card>
          )}

          {seeVerifications && (
            <Card>
              <CardHeader className="flex-row items-start justify-between space-y-0 gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ShieldCheck className="h-4 w-4" aria-hidden /> Verification requests
                    <Badge variant="secondary">{d?.verifications.length ?? 0}</Badge>
                  </CardTitle>
                  <CardDescription>Providers and funders whose console stays locked until you decide.</CardDescription>
                </div>
                <Button asChild size="sm" variant="outline">
                  <Link to="/admin/partner-verifications">
                    Open <ArrowRight className="ml-1 h-4 w-4" aria-hidden />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent>
                {d?.verifications.length ? (
                  <ul className="divide-y text-sm">
                    {d.verifications.map((v) => (
                      <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <div>
                          <div className="font-medium">{v.organization_name}</div>
                          <div className="text-xs capitalize text-muted-foreground">
                            {v.partner_kind.replace(/_/g, " ")} · Received {formatDateSA(v.created_at)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary" className="capitalize">{statusLabel(v.status)}</Badge>
                          <Button asChild size="sm" variant="ghost">
                            <Link to="/admin/partner-verifications">Review</Link>
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No verification requests waiting.</p>
                )}
              </CardContent>
            </Card>
          )}

          {seePayments && (
            <Card>
              <CardHeader className="flex-row items-start justify-between space-y-0 gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ReceiptText className="h-4 w-4" aria-hidden /> Payment approvals
                    <Badge variant="secondary">{(d?.paymentRequests.length ?? 0) + (d?.payoutApprovals.length ?? 0)}</Badge>
                  </CardTitle>
                  <CardDescription>Payment requests submitted for sign-off and student payouts awaiting a second approver.</CardDescription>
                </div>
                <Button asChild size="sm" variant="outline">
                  <Link to="/admin/payment-requests">
                    Open <ArrowRight className="ml-1 h-4 w-4" aria-hidden />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Payment requests</p>
                  {d?.paymentRequests.length ? (
                    <ul className="divide-y text-sm">
                      {d.paymentRequests.map((r) => (
                        <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                          <div>
                            <div className="font-medium">{r.title}</div>
                            <div className="text-xs text-muted-foreground">
                              {r.reference} · Submitted {formatDateSA(r.requested_at ?? r.created_at)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{money(r.total)}</span>
                            <Button asChild size="sm" variant="ghost">
                              <Link to="/admin/payment-requests">Review</Link>
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">No payment requests waiting.</p>
                  )}
                </div>

                <div>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Student payout approvals</p>
                  {d?.payoutApprovals.length ? (
                    <ul className="divide-y text-sm">
                      {d.payoutApprovals.map((p) => (
                        <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                          <div>
                            <div className="font-medium">{p.purpose ?? "Student payout"}</div>
                            <div className="text-xs text-muted-foreground">Raised {formatDateSA(p.created_at)}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{money(p.amount)}</span>
                            <Button asChild size="sm" variant="ghost">
                              <Link to="/admin/payout-approvals">Review</Link>
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">No payouts waiting for approval.</p>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
