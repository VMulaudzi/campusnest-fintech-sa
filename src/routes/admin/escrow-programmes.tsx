import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Landmark, Loader2, Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import {
  closeEscrowProgrammeAccount,
  decideEscrowProgrammeAccount,
  getEscrowWorkspace,
  recordEscrowDeposit,
  saveEscrowProgrammeAccount,
  submitEscrowProgrammeAccount,
  suspendEscrowProgrammeAccount,
} from "@/lib/pay-escrow.functions";

export const Route = createFileRoute("/admin/escrow-programmes")({
  head: () => ({
    meta: [
      { title: "Programme escrow accounts — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Open a funder escrow account per programme and academic year, deposit funds, and track reserved, settled and available balances.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const zar = (v: number) =>
  `R ${Number(v ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const NONE = "none";

function Page() {
  const qc = useQueryClient();
  const load = useServerFn(getEscrowWorkspace);
  const save = useServerFn(saveEscrowProgrammeAccount);
  const submit = useServerFn(submitEscrowProgrammeAccount);
  const decide = useServerFn(decideEscrowProgrammeAccount);
  const suspend = useServerFn(suspendEscrowProgrammeAccount);
  const deposit = useServerFn(recordEscrowDeposit);
  const close = useServerFn(closeEscrowProgrammeAccount);

  const q = useQuery({
    queryKey: ["escrow-programmes"],
    queryFn: () => load({ data: undefined as never }),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["escrow-programmes"] });

  const [form, setForm] = useState({
    name: "",
    funderId: "",
    universityId: NONE,
    programmeCode: "",
    academicYear: String(new Date().getFullYear()),
    bankName: "",
    accountHolder: "",
    accountNumberLast4: "",
    openingBalance: "0",
  });
  const [amount, setAmount] = useState<Record<string, string>>({});

  const mSave = useAction(save, "Escrow account saved", refresh);
  const mSubmit = useAction(submit, "Sent for approval", refresh);
  const mDecide = useAction(decide, "Decision recorded", refresh);
  const mSuspend = useAction(suspend, "Account updated", refresh);
  const mDeposit = useAction(deposit, "Deposit recorded", refresh);
  const mClose = useAction(close, "Account closed", refresh);

  const data = q.data;

  return (
    <div>
      <PageHeader
        title="Programme escrow accounts"
        description="One ring-fenced account per funder programme and academic year. Money sits here until a student payment is reserved and released."
      />

      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Landmark className="h-4 w-4" /> Open a programme account
          </CardTitle>
          <CardDescription>
            The opening balance is recorded as the first deposit once the account is approved.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label className="text-xs">Account name</Label>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="NSFAS Living Allowance 2026"
            />
          </div>
          <div>
            <Label className="text-xs">Funder</Label>
            <Select value={form.funderId} onValueChange={(v) => setForm({ ...form, funderId: v })}>
              <SelectTrigger>
                <SelectValue placeholder="Choose a funder" />
              </SelectTrigger>
              <SelectContent>
                {(data?.funders ?? []).map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Institution (optional)</Label>
            <Select
              value={form.universityId}
              onValueChange={(v) => setForm({ ...form, universityId: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>All institutions</SelectItem>
                {(data?.universities ?? []).map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Programme code</Label>
            <Input
              value={form.programmeCode}
              onChange={(e) => setForm({ ...form, programmeCode: e.target.value })}
              placeholder="LIVING-ALLOWANCE"
            />
          </div>
          <div>
            <Label className="text-xs">Academic year</Label>
            <Input
              value={form.academicYear}
              onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
            />
          </div>
          <div>
            <Label className="text-xs">Opening balance</Label>
            <Input
              type="number"
              step="0.01"
              value={form.openingBalance}
              onChange={(e) => setForm({ ...form, openingBalance: e.target.value })}
            />
          </div>
          <div>
            <Label className="text-xs">Bank</Label>
            <Input
              value={form.bankName}
              onChange={(e) => setForm({ ...form, bankName: e.target.value })}
              placeholder="Standard Bank"
            />
          </div>
          <div>
            <Label className="text-xs">Account holder</Label>
            <Input
              value={form.accountHolder}
              onChange={(e) => setForm({ ...form, accountHolder: e.target.value })}
            />
          </div>
          <div>
            <Label className="text-xs">Last 4 digits</Label>
            <Input
              maxLength={4}
              value={form.accountNumberLast4}
              onChange={(e) =>
                setForm({ ...form, accountNumberLast4: e.target.value.replace(/\D/g, "") })
              }
            />
          </div>
          <div className="flex items-end">
            <Button
              disabled={mSave.isPending}
              onClick={() =>
                mSave.mutate({
                  data: {
                    name: form.name,
                    funderId: form.funderId,
                    universityId: form.universityId === NONE ? null : form.universityId,
                    programmeCode: form.programmeCode || null,
                    academicYear: form.academicYear || null,
                    bankName: form.bankName || null,
                    accountHolder: form.accountHolder || null,
                    accountNumberLast4: form.accountNumberLast4 || null,
                    openingBalance: Number(form.openingBalance) || 0,
                  },
                })
              }
            >
              <Plus className="mr-1 h-4 w-4" /> Create account
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {q.isLoading ? (
            <div className="flex justify-center p-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : q.error ? (
            <div className="p-10 text-center text-sm text-destructive">
              {(q.error as Error).message}
            </div>
          ) : (data?.accounts ?? []).length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              No programme accounts yet.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead>
                  <TableHead>Programme</TableHead>
                  <TableHead className="text-right">Deposits</TableHead>
                  <TableHead className="text-right">Reserved</TableHead>
                  <TableHead className="text-right">Available</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.accounts ?? []).map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>
                      <div className="font-medium">{a.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {a.funderName ?? "—"} · {a.universityName ?? "All institutions"}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {a.programmeCode ?? "—"}
                      <div className="text-xs text-muted-foreground">{a.academicYear ?? "—"}</div>
                    </TableCell>
                    <TableCell className="text-right">{zar(a.balances.deposits)}</TableCell>
                    <TableCell className="text-right">{zar(a.balances.reserved)}</TableCell>
                    <TableCell className="text-right font-medium">
                      {zar(a.balances.available)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {a.status.replace(/_/g, " ")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {a.status === "draft" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => mSubmit.mutate({ data: { accountId: a.id } })}
                          >
                            Submit
                          </Button>
                        )}
                        {a.status === "pending_approval" && data?.canApprove && (
                          <>
                            <Button
                              size="sm"
                              onClick={() =>
                                mDecide.mutate({
                                  data: {
                                    accountId: a.id,
                                    decision: "activate",
                                    notes: "Approved for funding",
                                  },
                                })
                              }
                            >
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                mDecide.mutate({
                                  data: { accountId: a.id, decision: "reject", notes: "Rejected" },
                                })
                              }
                            >
                              Reject
                            </Button>
                          </>
                        )}
                        {a.status === "approved" && (
                          <>
                            <Input
                              className="h-8 w-28"
                              placeholder="Amount"
                              value={amount[a.id] ?? ""}
                              onChange={(e) => setAmount((s) => ({ ...s, [a.id]: e.target.value }))}
                            />
                            <Button
                              size="sm"
                              onClick={() =>
                                mDeposit.mutate({
                                  data: {
                                    accountId: a.id,
                                    amount: Number(amount[a.id]) || 0,
                                    description: "Funder deposit",
                                  },
                                })
                              }
                            >
                              Deposit
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                mSuspend.mutate({
                                  data: {
                                    accountId: a.id,
                                    suspend: true,
                                    reason: "Suspended by finance",
                                  },
                                })
                              }
                            >
                              Suspend
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                mClose.mutate({
                                  data: { accountId: a.id, reason: "Programme completed" },
                                })
                              }
                            >
                              Close
                            </Button>
                          </>
                        )}
                        {a.status === "suspended" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              mSuspend.mutate({
                                data: { accountId: a.id, suspend: false, reason: "Reinstated" },
                              })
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

      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">Recent movements</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Account</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Note</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.movements ?? []).map((m) => (
                <TableRow key={m.id}>
                  <TableCell>{new Date(m.createdAt).toLocaleString()}</TableCell>
                  <TableCell>{m.accountName}</TableCell>
                  <TableCell className="capitalize">{m.entryType.replace(/_/g, " ")}</TableCell>
                  <TableCell className="text-right">{zar(m.amount)}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {m.description ?? m.reference ?? "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function useAction<TVariables>(
  fn: (variables: TVariables) => Promise<unknown>,
  ok: string,
  refresh: () => void,
) {
  return useMutation({
    mutationFn: (variables: TVariables) => fn(variables),
    onSuccess: () => {
      toast.success(ok);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
}
