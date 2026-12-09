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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Landmark, Loader2, XCircle } from "lucide-react";
import {
  getBankAccounts,
  saveBankAccountDetails,
  setBankAccountVerification,
} from "@/lib/pay-bank-accounts.functions";
import type { BankAccountRow } from "@/lib/pay-bank-accounts.functions";

export const Route = createFileRoute("/admin/pay-bank-accounts")({
  head: () => ({
    meta: [
      { title: "Bank accounts — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Connect a real bank account to every escrow pot and every merchant so Grow-Link Pay releases can settle for real instead of being simulated.",
      },
      { property: "og:title", content: "Bank accounts — Grow-Link Pay" },
      {
        property: "og:description",
        content: "Escrow and merchant bank account setup for Grow-Link Pay settlement.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const STATUS: Record<string, { label: string; variant: "default" | "secondary" | "destructive" }> =
  {
    pending: { label: "Awaiting check", variant: "secondary" },
    verified: { label: "Provider verified", variant: "default" },
    rejected: { label: "Rejected", variant: "destructive" },
  };

type FormState = {
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  branchCode: string;
  bankPartnerId: string;
};

const emptyForm: FormState = {
  bankName: "",
  accountHolder: "",
  accountNumber: "",
  branchCode: "",
  bankPartnerId: "",
};
const mutationErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

function Page() {
  const qc = useQueryClient();
  const loadFn = useServerFn(getBankAccounts);
  const saveFn = useServerFn(saveBankAccountDetails);
  const verifyFn = useServerFn(setBankAccountVerification);

  const [editing, setEditing] = useState<BankAccountRow | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);

  const { data, isLoading, error } = useQuery({
    queryKey: ["pay-bank-accounts"],
    queryFn: () => loadFn({ data: undefined as never }),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["pay-bank-accounts"] });

  const save = useMutation({
    mutationFn: () =>
      saveFn({
        data: {
          kind: editing!.kind,
          id: editing!.id,
          bankName: form.bankName,
          accountHolder: form.accountHolder,
          accountNumber: form.accountNumber,
          branchCode: form.branchCode,
          bankPartnerId: form.bankPartnerId || null,
        },
      }),
    onSuccess: () => {
      toast.success("Bank account saved. It now needs a check before it can settle.");
      setEditing(null);
      setForm(emptyForm);
      refresh();
    },
    onError: (error: unknown) =>
      toast.error(mutationErrorMessage(error, "Could not save the bank account.")),
  });

  const verify = useMutation({
    mutationFn: (v: { row: BankAccountRow; status: "rejected" }) =>
      verifyFn({ data: { kind: v.row.kind, id: v.row.id, status: v.status } }),
    onSuccess: () => {
      toast.success("Bank account updated.");
      refresh();
    },
    onError: (error: unknown) =>
      toast.error(mutationErrorMessage(error, "Could not update the bank account.")),
  });

  const open = (row: BankAccountRow) => {
    setEditing(row);
    setForm({
      bankName: row.bankName ?? "",
      accountHolder: row.accountHolder ?? "",
      accountNumber: "",
      branchCode: row.branchCode ?? "",
      bankPartnerId: row.bankPartnerId ?? "",
    });
  };

  const partners = data?.partners ?? [];
  const live = data?.settlementMode === "live";

  const rows = useMemo(
    () => ({ escrow: data?.escrow ?? [], merchants: data?.merchants ?? [] }),
    [data],
  );

  const renderTable = (list: BankAccountRow[], emptyText: string) => (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Bank account</TableHead>
            <TableHead>Partner</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                {emptyText}
              </TableCell>
            </TableRow>
          ) : (
            list.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <div className="font-medium">{r.name}</div>
                  {r.subtitle ? (
                    <div className="text-xs text-muted-foreground">{r.subtitle}</div>
                  ) : null}
                </TableCell>
                <TableCell className="text-sm">
                  {r.complete ? (
                    <>
                      <div>
                        {r.bankName} ···· {r.accountNumberLast4}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {r.accountHolder}
                        {r.branchCode ? ` · branch ${r.branchCode}` : ""}
                      </div>
                    </>
                  ) : (
                    <span className="text-muted-foreground">No account on file</span>
                  )}
                </TableCell>
                <TableCell className="text-sm">{r.bankPartnerName ?? "—"}</TableCell>
                <TableCell>
                  <Badge variant={STATUS[r.bankStatus]?.variant ?? "secondary"}>
                    {STATUS[r.bankStatus]?.label ?? r.bankStatus}
                  </Badge>
                </TableCell>
                <TableCell className="space-x-2 text-right">
                  <Button size="sm" variant="outline" onClick={() => open(r)}>
                    {r.complete ? "Edit" : "Connect"}
                  </Button>
                  {r.complete && r.bankStatus === "pending" ? (
                    <span className="text-xs text-muted-foreground">
                      Awaiting bank-provider verification
                    </span>
                  ) : null}
                  {r.bankStatus === "verified" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={verify.isPending}
                      onClick={() => verify.mutate({ row: r, status: "rejected" })}
                    >
                      <XCircle className="mr-1 h-3.5 w-3.5" />
                      Reject
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bank accounts"
        description="Add settlement accounts for escrow and merchants. Staff cannot mark an account verified; independent bank-provider evidence is required before payouts can proceed."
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
                <CardDescription>Settlement</CardDescription>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Landmark className="h-4 w-4" />
                  {live ? "Live" : "Simulated"}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                {live
                  ? "Provider-verified accounts settle through the active partner."
                  : "Connect and activate a live banking partner to move real money."}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Verified accounts</CardDescription>
                <CardTitle className="text-lg">
                  {data?.totals.verified ?? 0} of {data?.totals.accounts ?? 0}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                Escrow pots and merchants
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Missing details</CardDescription>
                <CardTitle className="text-lg">{data?.totals.missing ?? 0}</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                No account captured yet
              </CardContent>
            </Card>
          </div>

          {editing ? (
            <Card>
              <CardHeader>
                <CardTitle>{editing.name}</CardTitle>
                <CardDescription>
                  Only the last four digits of the account number are kept. Saving puts the account
                  back in the queue for checking.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="bankName">Bank</Label>
                  <Input
                    id="bankName"
                    value={form.bankName}
                    onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                    placeholder="e.g. Standard Bank"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="holder">Account holder</Label>
                  <Input
                    id="holder"
                    value={form.accountHolder}
                    onChange={(e) => setForm({ ...form, accountHolder: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="acct">Account number</Label>
                  <Input
                    id="acct"
                    inputMode="numeric"
                    value={form.accountNumber}
                    onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                    placeholder={
                      editing.accountNumberLast4
                        ? `Currently ···· ${editing.accountNumberLast4}`
                        : ""
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="branch">Branch code</Label>
                  <Input
                    id="branch"
                    inputMode="numeric"
                    maxLength={6}
                    value={form.branchCode}
                    onChange={(e) => setForm({ ...form, branchCode: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Settled through</Label>
                  <Select
                    value={form.bankPartnerId || "none"}
                    onValueChange={(v) =>
                      setForm({ ...form, bankPartnerId: v === "none" ? "" : v })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Choose a banking partner" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No partner yet</SelectItem>
                      {partners.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.partnerName}
                          {p.isActive ? " (active)" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex gap-2 sm:col-span-2">
                  <Button onClick={() => save.mutate()} disabled={save.isPending}>
                    {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Save
                    account
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setEditing(null);
                      setForm(emptyForm);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardContent className="pt-6">
              <Tabs defaultValue="escrow">
                <TabsList>
                  <TabsTrigger value="escrow">Escrow accounts ({rows.escrow.length})</TabsTrigger>
                  <TabsTrigger value="merchants">Merchants ({rows.merchants.length})</TabsTrigger>
                </TabsList>
                <TabsContent value="escrow" className="mt-4">
                  {renderTable(rows.escrow, "No escrow accounts yet.")}
                </TabsContent>
                <TabsContent value="merchants" className="mt-4">
                  {renderTable(rows.merchants, "No merchants yet.")}
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
