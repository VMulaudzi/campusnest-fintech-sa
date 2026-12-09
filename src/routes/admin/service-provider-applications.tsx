import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, ExternalLink, Search, UserPlus } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { ProviderDocumentReviewQueue } from "@/components/provider-document-checklist";
import { ProviderLoginsCard } from "@/components/provider-logins-card";
import { ProviderAssignResidences } from "@/components/provider-assign-residences";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDateSA } from "@/lib/dates";

export const Route = createFileRoute("/admin/service-provider-applications")({
  head: () => ({
    meta: [
      { title: "Service provider applications — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Review contractors who applied to join Grow-Link: check their details and documents, approve or decline them, and set up their sign-in.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="providers">
      <Page />
    </RequireModule>
  ),
});

type Row = {
  id: string;
  name: string;
  trade: string | null;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  hourly_rate: number | null;
  service_areas: string | null;
  about: string | null;
  registration_status: string;
  is_active: boolean;
  is_directory_listed: boolean;
  account_user_id: string | null;
  created_at: string;
};

const TONE: Record<string, string> = {
  pending: "bg-warning-soft text-warning",
  approved: "bg-success-soft text-success-ink",
  declined: "bg-destructive/10 text-destructive",
};

function Page() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const applyUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/providers/register`
      : "/providers/register";

  const apps = useQuery({
    queryKey: ["service-provider-applications"],
    queryFn: async (): Promise<Row[]> => {
      const { data, error } = await supabase
        .from("service_providers")
        .select(
          "id, name, trade, contact_person, email, phone, hourly_rate, service_areas, about, registration_status, is_active, is_directory_listed, account_user_id, created_at",
        )
        .is("owner_user_id", null)
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as Row[];
    },
  });

  const decide = useMutation({
    mutationFn: async ({
      id,
      status,
    }: {
      id: string;
      status: "pending" | "approved" | "declined";
    }) => {
      const { error } = await supabase
        .from("service_providers")
        .update({
          registration_status: status,
          is_active: status === "approved",
          is_directory_listed: status === "approved",
        })
        .eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: (_d, v) => {
      toast.success(
        v.status === "approved"
          ? "Approved — they are now listed in the directory"
          : v.status === "declined"
            ? "Application declined"
            : "Moved back to waiting for review",
      );
      void qc.invalidateQueries({ queryKey: ["service-provider-applications"] });
      void qc.invalidateQueries({ queryKey: ["provider-registrations"] });
      void qc.invalidateQueries({ queryKey: ["provider-directory"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = useMemo(() => apps.data ?? [], [apps.data]);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((r) =>
      [r.name, r.trade, r.contact_person, r.email, r.phone, r.service_areas]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [rows, q]);

  const byStatus = (status: string) =>
    filtered.filter((r) => (r.registration_status ?? "pending") === status);

  const list = (items: Row[], empty: string) =>
    apps.isLoading ? (
      <p className="p-3 text-sm text-muted-foreground">Loading applications…</p>
    ) : items.length === 0 ? (
      <p className="p-3 text-sm text-muted-foreground">{empty}</p>
    ) : (
      <ul className="divide-y divide-border rounded-md border border-border">
        {items.map((p) => (
          <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{p.name}</span>
                {p.trade ? <Badge variant="outline">{p.trade}</Badge> : null}
                <Badge className={TONE[p.registration_status] ?? "bg-muted text-foreground"}>
                  {p.registration_status ?? "pending"}
                </Badge>
                {p.account_user_id ? <Badge variant="outline">Has a sign-in</Badge> : null}
                {p.is_directory_listed ? <Badge variant="outline">Listed</Badge> : null}
              </div>
              <p className="text-xs text-muted-foreground">
                {[
                  p.contact_person,
                  p.phone,
                  p.email,
                  p.service_areas,
                  p.hourly_rate ? `R ${Number(p.hourly_rate).toLocaleString("en-ZA")}/h` : null,
                  `Applied ${formatDateSA(p.created_at)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {p.about ? (
                <p className="mt-1 max-w-2xl text-xs text-muted-foreground">{p.about}</p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {p.registration_status !== "approved" ? (
                <Button
                  size="sm"
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: p.id, status: "approved" })}
                >
                  Approve &amp; list
                </Button>
              ) : null}
              {p.registration_status !== "declined" ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: p.id, status: "declined" })}
                >
                  Decline
                </Button>
              ) : null}
              {p.registration_status === "approved" ? (
                <ProviderAssignResidences providerId={p.id} providerName={p.name} />
              ) : null}
              {p.registration_status !== "pending" ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: p.id, status: "pending" })}
                >
                  Reopen
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    );

  return (
    <div>
      <PageHeader
        title="Service provider applications"
        description="Contractors who applied to work on Grow-Link residences. Check their details and documents, approve or decline them, then give them a sign-in."
      />

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">How onboarding works</CardTitle>
            <CardDescription>
              1. They apply through the link below. 2. You check their documents. 3. You approve
              them. 4. You set up their sign-in. 5. You assign them to the residences they may work
              on.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserPlus className="h-4 w-4 text-primary" aria-hidden /> Invite a contractor to apply
            </CardTitle>
            <CardDescription>
              Share this link. They fill in their business details, choose a password, and land here
              for review.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2">
            <Input
              readOnly
              value={applyUrl}
              className="max-w-md"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button
              variant="outline"
              onClick={() => {
                void navigator.clipboard
                  .writeText(applyUrl)
                  .then(() => toast.success("Link copied"))
                  .catch(() => toast.error("Copy the link from the box instead"));
              }}
            >
              <Copy className="mr-1 h-4 w-4" aria-hidden /> Copy link
            </Button>
            <Button variant="ghost" asChild>
              <a href="/providers/register" target="_blank" rel="noreferrer">
                Open the form <ExternalLink className="ml-1 h-4 w-4" aria-hidden />
              </a>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="gap-3">
            <div>
              <CardTitle className="text-base">Applications</CardTitle>
              <CardDescription>
                Waiting for review first, then everyone you have already decided on.
              </CardDescription>
            </div>
            <div className="relative max-w-sm">
              <Search
                className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground"
                aria-hidden
              />
              <Input
                className="pl-8"
                placeholder="Search name, trade, contact or area…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="pending">
              <TabsList>
                <TabsTrigger value="pending">Waiting ({byStatus("pending").length})</TabsTrigger>
                <TabsTrigger value="approved">Approved ({byStatus("approved").length})</TabsTrigger>
                <TabsTrigger value="declined">Declined ({byStatus("declined").length})</TabsTrigger>
              </TabsList>
              <TabsContent value="pending" className="mt-4">
                {list(byStatus("pending"), "No applications waiting for review.")}
              </TabsContent>
              <TabsContent value="approved" className="mt-4">
                {list(byStatus("approved"), "No approved contractors yet.")}
              </TabsContent>
              <TabsContent value="declined" className="mt-4">
                {list(byStatus("declined"), "Nothing declined.")}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        <ProviderDocumentReviewQueue />
        <ProviderLoginsCard />
      </div>
    </div>
  );
}
