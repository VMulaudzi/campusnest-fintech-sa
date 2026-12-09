import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PayNotificationSettingsCard } from "@/components/pay-notification-settings-card";
import { toast } from "sonner";
import { Loader2, Landmark, UserCheck, ShieldCheck, History } from "lucide-react";
import {
  decideEscrowApproval,
  getEscrowOverview,
  setEscrowAgent,
  submitEscrowForApproval,
  toggleEscrowSuspension,
  type EscrowAccount,
  type EscrowStatus,
} from "@/lib/escrow-accounts.functions";

export const Route = createFileRoute("/admin/escrow-accounts")({
  head: () => ({
    meta: [
      { title: "Escrow accounts — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Set up Grow-Link Pay escrow accounts, assign a responsible agent and run the finance approval workflow before funds are held.",
      },
      { property: "og:title", content: "Escrow accounts — Grow-Link Pay" },
      {
        property: "og:description",
        content: "Escrow account setup with agent assignment and finance approval.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const zar = (n: number) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmt = (ts: string | null) =>
  ts ? new Date(ts).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" }) : "—";

const STATUS: Record<
  EscrowStatus,
  { label: string; variant: "default" | "secondary" | "outline" | "destructive" }
> = {
  draft: { label: "Draft", variant: "outline" },
  pending_approval: { label: "Awaiting approval", variant: "secondary" },
  approved: { label: "Approved", variant: "default" },
  rejected: { label: "Rejected", variant: "destructive" },
  suspended: { label: "Suspended", variant: "destructive" },
};

const ACTION_LABEL: Record<string, string> = {
  created: "Account created",
  updated: "Details updated",
  agent_assigned: "Agent assigned",
  agent_cleared: "Agent removed",
  submitted: "Submitted for approval",
  approved: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
  reinstated: "Reinstated",
};

const CATEGORY_LABEL: Record<string, string> = {
  general: "General (all categories)",
  accommodation: "Accommodation",
  living_allowance: "Living allowance",
  tuition: "Tuition",
  books: "Books & learning material",
  transport: "Transport",
  other: "Other allowance",
};

const emptyForm = {
  id: null as string | null,
  name: "",
  purpose: "",
  category: "general",
  academicYear: String(new Date().getFullYear()),
  funderId: "none",
  universityId: "none",
  accommodationId: "none",
  bankName: "",
  accountHolder: "",
  accountNumberLast4: "",
  branchCode: "",
  currency: "ZAR",
  openingBalance: "",
};

function Page() {
  const qc = useQueryClient();
  const overviewFn = useServerFn(getEscrowOverview);
  const agentFn = useServerFn(setEscrowAgent);
  const submitFn = useServerFn(submitEscrowForApproval);
  const decideFn = useServerFn(decideEscrowApproval);
  const suspendFn = useServerFn(toggleEscrowSuspension);

  const [form, setForm] = useState(emptyForm);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [deciding, setDeciding] = useState<{
    account: EscrowAccount;
    decision: "approved" | "rejected";
  } | null>(null);
  const [notes, setNotes] = useState("");
  const [suspending, setSuspending] = useState<EscrowAccount | null>(null);
  const [suspendReason, setSuspendReason] = useState("");

  const overview = useQuery({
    queryKey: ["escrow-overview"],
    queryFn: () => overviewFn({ data: undefined as never }),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["escrow-overview"] });
  const fail = (e: unknown) =>
    toast.error(e instanceof Error ? e.message : "Something went wrong.");

  const save = useMutation({
    mutationFn: async () => {
      const { upsertEscrowAccount } = await import("@/lib/escrow-accounts.functions");
      return upsertEscrowAccount({
        data: {
          id: form.id,
          name: form.name,
          purpose: form.purpose || null,
          category: form.category as never,
          academicYear: form.academicYear || null,
          funderId: form.funderId === "none" ? null : form.funderId,
          universityId: form.universityId === "none" ? null : form.universityId,
          accommodationId: form.accommodationId === "none" ? null : form.accommodationId,

          bankName: form.bankName || null,
          accountHolder: form.accountHolder || null,
          accountNumberLast4: form.accountNumberLast4 || null,
          branchCode: form.branchCode || null,
          currency: form.currency || "ZAR",
          openingBalance: Number(form.openingBalance || 0),
        },
      });
    },
    onSuccess: () => {
      toast.success(form.id ? "Escrow account updated." : "Escrow account created as a draft.");
      setForm(emptyForm);
      invalidate();
    },
    onError: fail,
  });

  const assign = useMutation({
    mutationFn: (v: { accountId: string; agentUserId: string | null }) => agentFn({ data: v }),
    onSuccess: () => {
      toast.success("Agent assignment saved.");
      invalidate();
    },
    onError: fail,
  });

  const submit = useMutation({
    mutationFn: (accountId: string) => submitFn({ data: { accountId } }),
    onSuccess: () => {
      toast.success("Sent to finance for approval.");
      invalidate();
    },
    onError: fail,
  });

  const decide = useMutation({
    mutationFn: () =>
      decideFn({ data: { accountId: deciding!.account.id, decision: deciding!.decision, notes } }),
    onSuccess: () => {
      toast.success(
        deciding?.decision === "approved" ? "Escrow account approved." : "Escrow account rejected.",
      );
      setDeciding(null);
      setNotes("");
      invalidate();
    },
    onError: fail,
  });

  const suspend = useMutation({
    mutationFn: (v: { accountId: string; suspend: boolean; reason: string }) =>
      suspendFn({ data: v }),
    onSuccess: () => {
      toast.success("Escrow status updated.");
      setSuspending(null);
      setSuspendReason("");
      invalidate();
    },
    onError: fail,
  });

  const data = overview.data;

  /** Suggest a readable account name from funder · category · institution · year. */
  const suggestName = (f: typeof form) => {
    const funder = data?.funders.find((x) => x.id === f.funderId)?.name;
    const uni = data?.universities.find((x) => x.id === f.universityId)?.name;
    const parts = [
      funder,
      CATEGORY_LABEL[f.category]?.replace(" (all categories)", ""),
      uni,
      f.academicYear,
    ].filter(Boolean);
    return parts.join(" · ");
  };
  /** Keep the name in step with the scope while the user has not typed their own. */
  const withName = (next: typeof form) =>
    next.id || (next.name && next.name !== suggestName(form))
      ? next
      : { ...next, name: suggestName(next) };

  const accounts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.accounts ?? []).filter((a) => {
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (categoryFilter !== "all" && a.category !== categoryFilter) return false;
      if (!term) return true;
      return [
        a.name,
        a.bankName,
        a.agentName,
        a.funderName,
        a.universityName,
        a.accommodationName,
      ].some((v) => (v ?? "").toLowerCase().includes(term));
    });
  }, [data, statusFilter, categoryFilter, search]);

  const pending = (data?.accounts ?? []).filter((a) => a.status === "pending_approval");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Escrow accounts"
        description="Set up Grow-Link Pay escrow accounts, assign the responsible agent and run the finance approval workflow before any funds are held."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          icon={Landmark}
          label="Escrow accounts"
          value={String(data?.accounts.length ?? 0)}
        />
        <StatCard icon={ShieldCheck} label="Awaiting approval" value={String(pending.length)} />
        <StatCard
          icon={UserCheck}
          label="Without an agent"
          value={String((data?.accounts ?? []).filter((a) => !a.agentUserId).length)}
        />
      </div>

      <Tabs defaultValue="accounts">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="accounts">Accounts</TabsTrigger>
          <TabsTrigger value="setup">{form.id ? "Edit account" : "New account"}</TabsTrigger>
          <TabsTrigger value="approvals">
            Approvals {pending.length ? `(${pending.length})` : ""}
          </TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
        </TabsList>

        <TabsContent value="accounts" className="mt-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            <Input
              className="max-w-xs"
              placeholder="Search account, bank, agent…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {Object.entries(STATUS).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All funding categories</SelectItem>
                {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Card>
            <CardContent className="overflow-x-auto p-0">
              {overview.isLoading ? (
                <div className="space-y-2 p-4">
                  {[0, 1, 2].map((i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              ) : accounts.length === 0 ? (
                <p className="p-6 text-sm text-muted-foreground">
                  No escrow accounts yet. Create one under “New account”.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Account</TableHead>
                      <TableHead>Banking</TableHead>
                      <TableHead>Assigned agent</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {accounts.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="align-top">
                          <div className="font-medium">{a.name}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            <Badge variant="secondary">
                              {CATEGORY_LABEL[a.category] ?? a.category}
                            </Badge>
                            {a.academicYear && <Badge variant="outline">{a.academicYear}</Badge>}
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {a.funderName ?? "No funder"} · {a.universityName ?? "No institution"} ·{" "}
                            {a.accommodationName ?? "No residence"} · opening{" "}
                            {zar(a.openingBalance)}
                          </div>
                        </TableCell>

                        <TableCell className="align-top text-sm">
                          {a.bankName ?? "—"}
                          <div className="text-xs text-muted-foreground">
                            {a.accountHolder ?? "—"} · ••••{a.accountNumberLast4 ?? "----"}
                          </div>
                        </TableCell>
                        <TableCell className="align-top">
                          <Select
                            value={a.agentUserId ?? "none"}
                            onValueChange={(v) =>
                              assign.mutate({
                                accountId: a.id,
                                agentUserId: v === "none" ? null : v,
                              })
                            }
                          >
                            <SelectTrigger className="w-56">
                              <SelectValue placeholder="Assign agent" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">No agent</SelectItem>
                              {(data?.agents ?? []).map((ag) => (
                                <SelectItem key={ag.userId} value={ag.userId}>
                                  {ag.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <div className="mt-1 text-xs text-muted-foreground">
                            Assigned {fmt(a.agentAssignedAt)}
                          </div>
                        </TableCell>
                        <TableCell className="align-top">
                          <Badge variant={STATUS[a.status].variant}>{STATUS[a.status].label}</Badge>
                          {a.decisionNotes && (
                            <div className="mt-1 max-w-56 text-xs text-muted-foreground">
                              {a.decisionNotes}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="flex flex-wrap justify-end gap-2">
                            {(a.status === "draft" || a.status === "rejected") && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    setForm({
                                      id: a.id,
                                      name: a.name,
                                      purpose: a.purpose ?? "",
                                      category: a.category ?? "general",
                                      academicYear: a.academicYear ?? "",
                                      funderId: a.funderId ?? "none",
                                      universityId: a.universityId ?? "none",
                                      accommodationId: a.accommodationId ?? "none",

                                      bankName: a.bankName ?? "",
                                      accountHolder: a.accountHolder ?? "",
                                      accountNumberLast4: a.accountNumberLast4 ?? "",
                                      branchCode: a.branchCode ?? "",
                                      currency: a.currency,
                                      openingBalance: String(a.openingBalance ?? ""),
                                    })
                                  }
                                >
                                  Edit
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() => submit.mutate(a.id)}
                                  disabled={submit.isPending}
                                >
                                  Submit for approval
                                </Button>
                              </>
                            )}
                            {data?.canApprove && a.status === "approved" && (
                              <Button size="sm" variant="outline" onClick={() => setSuspending(a)}>
                                Suspend
                              </Button>
                            )}
                            {data?.canApprove && a.status === "suspended" && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  suspend.mutate({ accountId: a.id, suspend: false, reason: "" })
                                }
                              >
                                Reinstate
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="setup" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>{form.id ? "Edit escrow account" : "New escrow account"}</CardTitle>
              <CardDescription>
                Accounts start as drafts. Assign an agent and capture banking details, then submit
                for finance approval. Approved accounts are locked until suspended.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label="Funding category">
                <Select
                  value={form.category}
                  onValueChange={(v) => setForm(withName({ ...form, category: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                      <SelectItem key={k} value={k}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Institution">
                <Select
                  value={form.universityId}
                  onValueChange={(v) => setForm(withName({ ...form, universityId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select institution" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No institution</SelectItem>
                    {(data?.universities ?? []).map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Funder">
                <Select
                  value={form.funderId}
                  onValueChange={(v) => setForm(withName({ ...form, funderId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select funder" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No funder</SelectItem>
                    {(data?.funders ?? []).map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Academic year">
                <Input
                  inputMode="numeric"
                  maxLength={4}
                  value={form.academicYear}
                  placeholder="2026"
                  onChange={(e) =>
                    setForm(withName({ ...form, academicYear: e.target.value.replace(/\D/g, "") }))
                  }
                />
              </Field>
              <Field label="Account name">
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="NSFAS · Transport · University of Venda 2026"
                />
              </Field>
              <Field label="Purpose">
                <Input
                  value={form.purpose}
                  onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                  placeholder="Transport allowance escrow holdings"
                />
              </Field>
              <Field label="Residence (optional)">
                <Select
                  value={form.accommodationId}
                  onValueChange={(v) => setForm({ ...form, accommodationId: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select residence" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No residence</SelectItem>
                    {(data?.accommodations ?? []).map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field label="Bank">
                <Input
                  value={form.bankName}
                  onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                />
              </Field>
              <Field label="Account holder">
                <Input
                  value={form.accountHolder}
                  onChange={(e) => setForm({ ...form, accountHolder: e.target.value })}
                />
              </Field>
              <Field label="Account number (last 4 digits only)">
                <Input
                  inputMode="numeric"
                  maxLength={4}
                  value={form.accountNumberLast4}
                  onChange={(e) =>
                    setForm({ ...form, accountNumberLast4: e.target.value.replace(/\D/g, "") })
                  }
                />
              </Field>
              <Field label="Branch code">
                <Input
                  value={form.branchCode}
                  onChange={(e) => setForm({ ...form, branchCode: e.target.value })}
                />
              </Field>
              <Field label="Currency">
                <Input
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
                />
              </Field>
              <Field label="Opening balance">
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.openingBalance}
                  onChange={(e) => setForm({ ...form, openingBalance: e.target.value })}
                />
              </Field>
              <div className="sm:col-span-2 flex flex-wrap gap-2">
                <Button onClick={() => save.mutate()} disabled={save.isPending}>
                  {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {form.id ? "Save changes" : "Create draft account"}
                </Button>
                {form.id && (
                  <Button variant="outline" onClick={() => setForm(emptyForm)}>
                    Cancel edit
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="approvals" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Approval queue</CardTitle>
              <CardDescription>
                {data?.canApprove
                  ? "Approve or reject escrow accounts submitted by the setup team."
                  : "Only finance officers and super admins can decide these submissions."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {pending.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing is waiting for approval.</p>
              ) : (
                pending.map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border p-4"
                  >
                    <div className="min-w-0">
                      <div className="font-medium">{a.name}</div>
                      <div className="text-xs text-muted-foreground">
                        Agent: {a.agentName ?? "—"} · {a.bankName ?? "—"} ••••
                        {a.accountNumberLast4 ?? "----"} · submitted {fmt(a.submittedAt)}
                      </div>
                    </div>
                    {data?.canApprove && (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          onClick={() => {
                            setDeciding({ account: a, decision: "approved" });
                            setNotes("");
                          }}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setDeciding({ account: a, decision: "rejected" });
                            setNotes("");
                          }}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="h-4 w-4" /> Escrow audit trail
              </CardTitle>
              <CardDescription>
                Every setup, assignment and approval action, newest first.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {(data?.events ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No activity recorded yet.</p>
              ) : (
                (data?.events ?? []).map((e) => {
                  const account = data?.accounts.find((a) => a.id === e.accountId);
                  return (
                    <div key={e.id} className="rounded-md border border-border p-3 text-sm">
                      <div className="font-medium">{ACTION_LABEL[e.action] ?? e.action}</div>
                      <div className="text-xs text-muted-foreground">
                        {account?.name ?? "Escrow account"} · {e.actorName ?? "System"} ·{" "}
                        {fmt(e.createdAt)}
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications" className="mt-4">
          <PayNotificationSettingsCard
            audience="finance"
            description="Choose how escrow submissions and approval decisions reach you — in-portal notice, email or SMS — and set your own wording."
          />
        </TabsContent>
      </Tabs>

      <Dialog open={!!deciding} onOpenChange={(o) => !o && setDeciding(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {deciding?.decision === "approved"
                ? "Approve escrow account"
                : "Reject escrow account"}
            </DialogTitle>
            <DialogDescription>
              {deciding?.account.name} —{" "}
              {deciding?.decision === "approved"
                ? "the account will be able to hold escrow funds."
                : "give the setup team a written reason (at least 10 characters)."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="escrow-notes">Decision notes</Label>
            <Textarea
              id="escrow-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={4}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeciding(null)}>
              Cancel
            </Button>
            <Button onClick={() => decide.mutate()} disabled={decide.isPending}>
              {decide.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!suspending} onOpenChange={(o) => !o && setSuspending(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suspend escrow account</DialogTitle>
            <DialogDescription>
              {suspending?.name} will stop accepting escrow holds until reinstated.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="suspend-reason">Reason</Label>
            <Textarea
              id="suspend-reason"
              rows={4}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspending(null)}>
              Cancel
            </Button>
            <Button
              onClick={() =>
                suspend.mutate({ accountId: suspending!.id, suspend: true, reason: suspendReason })
              }
              disabled={suspend.isPending}
            >
              {suspend.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Suspend
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Landmark;
  label: string;
  value: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <span className="rounded-md bg-primary/10 p-2 text-primary">
          <Icon className="h-5 w-5" />
        </span>
        <div>
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="text-xl font-semibold">{value}</div>
        </div>
      </CardContent>
    </Card>
  );
}
