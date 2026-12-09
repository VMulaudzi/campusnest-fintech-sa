import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { Landmark, Loader2, PlugZap, ShieldCheck } from "lucide-react";
import {
  checkBankPartnerConnection,
  getBankPartners,
  makeBankPartnerActive,
  upsertBankPartner,
} from "@/lib/pay-bank-partner.functions";
import type { BankPartner } from "@/lib/pay-bank-partner.functions";

export const Route = createFileRoute("/admin/pay-bank-partner")({
  head: () => ({
    meta: [
      { title: "Banking partner connection — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Connect the banking or payment-services partner that settles Grow-Link Pay releases, and see whether settlement is live or simulated.",
      },
      { property: "og:title", content: "Banking partner connection — Grow-Link Pay" },
      {
        property: "og:description",
        content: "Manage the settlement partner behind Grow-Link Pay releases.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const STATUS_LABEL: Record<string, string> = {
  not_connected: "Not connected",
  pending: "Awaiting partner",
  connected: "Connected",
  suspended: "Suspended",
};
const isPartnerMode = (value: string): value is BankPartner["mode"] =>
  value === "simulated" || value === "live";
const isPartnerStatus = (value: string): value is BankPartner["status"] =>
  Object.prototype.hasOwnProperty.call(STATUS_LABEL, value);
const mutationErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

const blank = {
  id: null as string | null,
  partnerName: "",
  mode: "simulated" as "simulated" | "live",
  status: "not_connected" as BankPartner["status"],
  contactName: "",
  contactEmail: "",
  apiBaseUrl: "",
  settlementAccountLast4: "",
  notes: "",
};

function Page() {
  const qc = useQueryClient();
  const loadFn = useServerFn(getBankPartners);
  const saveFn = useServerFn(upsertBankPartner);
  const activateFn = useServerFn(makeBankPartnerActive);
  const testFn = useServerFn(checkBankPartnerConnection);

  const [form, setForm] = useState(blank);

  const { data, isLoading, error } = useQuery({
    queryKey: ["pay-bank-partners"],
    queryFn: () => loadFn({ data: undefined as never }),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["pay-bank-partners"] });

  const save = useMutation({
    mutationFn: () => saveFn({ data: { ...form } }),
    onSuccess: () => {
      toast.success("Banking partner saved.");
      setForm(blank);
      refresh();
    },
    onError: (error: unknown) =>
      toast.error(mutationErrorMessage(error, "Could not save the banking partner.")),
  });

  const activate = useMutation({
    mutationFn: (partnerId: string) => activateFn({ data: { partnerId } }),
    onSuccess: () => {
      toast.success("Settlement route updated.");
      refresh();
    },
    onError: (error: unknown) =>
      toast.error(mutationErrorMessage(error, "Could not set the settlement route.")),
  });

  const test = useMutation({
    mutationFn: (partnerId: string) => testFn({ data: { partnerId } }),
    onSuccess: (p) => {
      toast.success(p.lastTestResult ?? "Connection checked.");
      refresh();
    },
    onError: (error: unknown) =>
      toast.error(mutationErrorMessage(error, "Could not check the connection.")),
  });

  const edit = (p: BankPartner) =>
    setForm({
      id: p.id,
      partnerName: p.partnerName,
      mode: p.mode,
      status: p.status,
      contactName: p.contactName ?? "",
      contactEmail: p.contactEmail ?? "",
      apiBaseUrl: p.apiBaseUrl ?? "",
      settlementAccountLast4: p.settlementAccountLast4 ?? "",
      notes: p.notes ?? "",
    });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Banking partner connection"
        description="Choose who executes settlement for Grow-Link Pay releases. Until a partner is connected and live, releases are recorded and marked as sent — no money moves."
      />

      {error ? (
        <Card>
          <CardContent className="py-6 text-sm text-destructive">{error.message}</CardContent>
        </Card>
      ) : null}

      {isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Settlement route</CardDescription>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Landmark className="h-4 w-4" />
                  {data?.activePartner?.partnerName ?? "None selected"}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Badge variant={data?.settlementMode === "live" ? "default" : "secondary"}>
                  {data?.settlementMode === "live" ? "Live transfers" : "Simulated transfers"}
                </Badge>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Awaiting settlement</CardDescription>
                <CardTitle className="text-lg">{data?.pendingReleases ?? 0}</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                Reserved or released payments
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Settled this month</CardDescription>
                <CardTitle className="text-lg">{data?.settledThisMonth ?? 0}</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                Confirmed against the bank
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{form.id ? "Edit partner" : "Add a banking partner"}</CardTitle>
              <CardDescription>
                Capture the partner, who to contact and the secure service address they give you.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="partnerName">Partner name</Label>
                <Input
                  id="partnerName"
                  value={form.partnerName}
                  onChange={(e) => setForm({ ...form, partnerName: e.target.value })}
                  placeholder="e.g. Standard Bank Business Payments"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contactName">Contact person</Label>
                <Input
                  id="contactName"
                  value={form.contactName}
                  onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contactEmail">Contact email</Label>
                <Input
                  id="contactEmail"
                  type="email"
                  value={form.contactEmail}
                  onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="apiBaseUrl">Secure service address</Label>
                <Input
                  id="apiBaseUrl"
                  value={form.apiBaseUrl}
                  onChange={(e) => setForm({ ...form, apiBaseUrl: e.target.value })}
                  placeholder="https://"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Transfers</Label>
                <Select
                  value={form.mode}
                  onValueChange={(value) => {
                    if (isPartnerMode(value)) setForm((current) => ({ ...current, mode: value }));
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="simulated">Simulated — recorded only</SelectItem>
                    <SelectItem value="live">Live — partner moves the money</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Connection status</Label>
                <Select
                  value={form.status}
                  onValueChange={(value) => {
                    if (isPartnerStatus(value))
                      setForm((current) => ({ ...current, status: value }));
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(STATUS_LABEL).map(([v, l]) => (
                      <SelectItem key={v} value={v}>
                        {l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="last4">Settlement account (last 4)</Label>
                <Input
                  id="last4"
                  inputMode="numeric"
                  maxLength={4}
                  value={form.settlementAccountLast4}
                  onChange={(e) => setForm({ ...form, settlementAccountLast4: e.target.value })}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="notes">Notes</Label>
                <Textarea
                  id="notes"
                  rows={3}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Mandate reference, agreed cut-off times, settlement days."
                />
              </div>
              <div className="flex gap-2 sm:col-span-2">
                <Button onClick={() => save.mutate()} disabled={save.isPending}>
                  {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {form.id ? "Save changes" : "Add partner"}
                </Button>
                {form.id ? (
                  <Button variant="ghost" onClick={() => setForm(blank)}>
                    Cancel
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Partners</CardTitle>
              <CardDescription>Only one partner settles at a time.</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Partner</TableHead>
                    <TableHead>Transfers</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Last check</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(data?.partners ?? []).length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="py-8 text-center text-sm text-muted-foreground"
                      >
                        No banking partner yet. Add one above — Pay keeps running in simulated mode
                        until then.
                      </TableCell>
                    </TableRow>
                  ) : (
                    (data?.partners ?? []).map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>
                          <div className="font-medium">{p.partnerName}</div>
                          <div className="text-xs text-muted-foreground">
                            {p.contactName ?? "—"}
                            {p.contactEmail ? ` · ${p.contactEmail}` : ""}
                            {p.settlementAccountLast4 ? ` · •••• ${p.settlementAccountLast4}` : ""}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={p.mode === "live" ? "default" : "secondary"}>
                            {p.mode === "live" ? "Live" : "Simulated"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className="text-sm">{STATUS_LABEL[p.status]}</span>
                            {p.isActive ? (
                              <Badge className="gap-1">
                                <ShieldCheck className="h-3 w-3" />
                                Settling
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="max-w-[16rem] text-xs text-muted-foreground">
                          {p.lastTestedAt
                            ? new Date(p.lastTestedAt).toLocaleString("en-ZA")
                            : "Never"}
                          {p.lastTestResult ? <div>{p.lastTestResult}</div> : null}
                        </TableCell>
                        <TableCell className="space-x-2 text-right">
                          <Button size="sm" variant="outline" onClick={() => edit(p)}>
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={test.isPending}
                            onClick={() => test.mutate(p.id)}
                          >
                            <PlugZap className="mr-1 h-3.5 w-3.5" />
                            Check
                          </Button>
                          {!p.isActive ? (
                            <Button
                              size="sm"
                              disabled={activate.isPending}
                              onClick={() => activate.mutate(p.id)}
                            >
                              Use for settlement
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
