import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, BadgeCheck, Banknote, Loader2, ShieldCheck, Undo2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  decideStudentBank,
  failStudentPayout,
  getPaymentsWorkspace,
  releaseStudentPayout,
  reserveStudentPayout,
  resolvePayException,
  reverseStudentPayout,
  settleStudentPayout,
} from "@/lib/pay-payments.functions";

export const Route = createFileRoute("/admin/pay-payments")({
  head: () => ({
    meta: [
      { title: "Student payment release — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Verify student bank details, reserve funds in escrow, release payments with a second approver, and handle failures and reversals.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const money = (v: number) =>
  `R ${Number(v ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Page() {
  const qc = useQueryClient();
  const load = useServerFn(getPaymentsWorkspace);
  const reserve = useServerFn(reserveStudentPayout);
  const release = useServerFn(releaseStudentPayout);
  const settle = useServerFn(settleStudentPayout);
  const fail = useServerFn(failStudentPayout);
  const reverse = useServerFn(reverseStudentPayout);
  const decideBank = useServerFn(decideStudentBank);
  const resolveExc = useServerFn(resolvePayException);

  const [reference, setReference] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<Record<string, string>>({});

  const workspace = useQuery({
    queryKey: ["pay-payments"],
    queryFn: () => load({ data: undefined as never }),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["pay-payments"] });

  const mReserve = useActionMutation(reserve, "Funds reserved in escrow", refresh);
  const mRelease = useActionMutation(release, "Payment released to the bank", refresh);
  const mSettle = useActionMutation(settle, "Payment marked as settled", refresh);
  const mFail = useActionMutation(fail, "Payment marked as failed", refresh);
  const mReverse = useActionMutation(reverse, "Payment reversed", refresh);
  const mBank = useActionMutation(decideBank, "Bank account updated", refresh);
  const mExc = useActionMutation(resolveExc, "Exception closed", refresh);

  const data = workspace.data;
  const totals = data?.totals;

  const openExceptions = useMemo(
    () => (data?.exceptions ?? []).filter((e) => !e.resolvedAt),
    [data],
  );

  if (workspace.isLoading) {
    return (
      <div className="flex justify-center p-16">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (workspace.error) {
    return (
      <div className="p-10 text-center text-sm text-destructive">
        {(workspace.error as Error).message}
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Student payment release"
        description="Verify bank details, reserve the money in escrow, and release with a second approver. Failures and reversals return the money to the programme account."
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        {[
          { label: "Awaiting verification", value: totals?.awaiting ?? 0 },
          { label: "Reserved", value: totals?.reserved ?? 0 },
          { label: "Sent to bank", value: totals?.processing ?? 0 },
          { label: "Paid", value: totals?.paid ?? 0 },
        ].map((c) => (
          <Card key={c.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground">{c.label}</CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-semibold">{c.value}</CardContent>
          </Card>
        ))}
      </div>

      <Tabs defaultValue="payments">
        <TabsList>
          <TabsTrigger value="payments">Payments</TabsTrigger>
          <TabsTrigger value="banks">Bank verification</TabsTrigger>
          <TabsTrigger value="exceptions">Exceptions ({openExceptions.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="payments" className="mt-4">
          <Card>
            <CardContent className="p-0">
              {(data?.payouts ?? []).length === 0 ? (
                <div className="p-10 text-center text-sm text-muted-foreground">
                  No student payments yet. They appear once a university-approved funding batch is
                  loaded.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Student</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead className="text-right">Gross</TableHead>
                      <TableHead className="text-right">Fee</TableHead>
                      <TableHead className="text-right">Net</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(data?.payouts ?? []).map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>
                          <div className="font-medium">{p.studentName}</div>
                          <div className="text-xs text-muted-foreground">
                            {p.escrowAccountName ?? "—"}
                          </div>
                        </TableCell>
                        <TableCell className="capitalize">{p.category}</TableCell>
                        <TableCell className="text-right">{money(p.grossAmount)}</TableCell>
                        <TableCell className="text-right">
                          {money(p.feeAmount)}
                          <div className="text-xs text-muted-foreground">
                            {p.feeRate.toFixed(2)}% · {p.feePayer}
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          {money(p.netAmount)}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="capitalize">
                            {p.status.replace(/_/g, " ")}
                          </Badge>
                          {p.exceptionReason ? (
                            <div className="mt-1 text-xs text-destructive">{p.exceptionReason}</div>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {p.status === "ready" && (
                              <Button
                                size="sm"
                                onClick={() => mReserve.mutate({ data: { payoutId: p.id } })}
                              >
                                <Banknote className="mr-1 h-3 w-3" /> Reserve
                              </Button>
                            )}
                            {p.status === "reserved" && (
                              <>
                                <Input
                                  className="h-8 w-36"
                                  placeholder="Bank reference"
                                  value={reference[p.id] ?? ""}
                                  onChange={(e) =>
                                    setReference((s) => ({ ...s, [p.id]: e.target.value }))
                                  }
                                />
                                <Button
                                  size="sm"
                                  onClick={() =>
                                    mRelease.mutate({
                                      data: { payoutId: p.id, reference: reference[p.id] ?? "" },
                                    })
                                  }
                                >
                                  <ShieldCheck className="mr-1 h-3 w-3" /> Release
                                </Button>
                              </>
                            )}
                            {p.status === "processing" && (
                              <>
                                <Button
                                  size="sm"
                                  onClick={() => mSettle.mutate({ data: { payoutId: p.id } })}
                                >
                                  <BadgeCheck className="mr-1 h-3 w-3" /> Settled
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    mFail.mutate({
                                      data: {
                                        payoutId: p.id,
                                        reason: reason[p.id] || "Bank returned the payment",
                                        returned: true,
                                      },
                                    })
                                  }
                                >
                                  Returned
                                </Button>
                              </>
                            )}
                            {p.status === "paid" && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  mReverse.mutate({
                                    data: {
                                      payoutId: p.id,
                                      reason: reason[p.id] || "Reversal requested by the funder",
                                    },
                                  })
                                }
                              >
                                <Undo2 className="mr-1 h-3 w-3" /> Reverse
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

        <TabsContent value="banks" className="mt-4">
          <Card>
            <CardContent className="p-0">
              {(data?.bankAccounts ?? []).length === 0 ? (
                <div className="p-10 text-center text-sm text-muted-foreground">
                  No student bank details captured yet.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Student</TableHead>
                      <TableHead>Bank</TableHead>
                      <TableHead>Account</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(data?.bankAccounts ?? []).map((b) => (
                      <TableRow key={b.id}>
                        <TableCell className="font-medium">{b.studentName}</TableCell>
                        <TableCell>{b.bankName ?? "—"}</TableCell>
                        <TableCell>•••• {b.accountNumberLast4 ?? "----"}</TableCell>
                        <TableCell>
                          <Badge
                            variant={b.status === "verified" ? "default" : "outline"}
                            className="capitalize"
                          >
                            {b.status.replace(/_/g, " ")}
                          </Badge>
                          {b.holdReason || b.failureReason ? (
                            <div className="mt-1 text-xs text-muted-foreground">
                              {b.holdReason ?? b.failureReason}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <Input
                              className="h-8 w-40"
                              placeholder="Reason (if not verifying)"
                              value={reason[b.id] ?? ""}
                              onChange={(e) => setReason((s) => ({ ...s, [b.id]: e.target.value }))}
                            />
                            <Button
                              size="sm"
                              onClick={() =>
                                mBank.mutate({ data: { accountId: b.id, decision: "verify" } })
                              }
                            >
                              Verify
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                mBank.mutate({
                                  data: {
                                    accountId: b.id,
                                    decision: "fail",
                                    reason: reason[b.id] ?? "",
                                  },
                                })
                              }
                            >
                              Fail
                            </Button>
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

        <TabsContent value="exceptions" className="mt-4">
          <Card>
            <CardContent className="p-0">
              {openExceptions.length === 0 ? (
                <div className="p-10 text-center text-sm text-muted-foreground">
                  No open exceptions.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Raised</TableHead>
                      <TableHead>Area</TableHead>
                      <TableHead>Issue</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {openExceptions.map((e) => (
                      <TableRow key={e.id}>
                        <TableCell>{new Date(e.createdAt).toLocaleString()}</TableCell>
                        <TableCell className="capitalize">{e.scope}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2 font-medium capitalize">
                            <AlertTriangle className="h-3 w-3 text-destructive" />{" "}
                            {e.code.replace(/_/g, " ")}
                          </div>
                          <div className="text-xs text-muted-foreground">{e.reason}</div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => mExc.mutate({ data: { exceptionId: e.id } })}
                          >
                            Close
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function useActionMutation<TVariables>(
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
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : "The action could not be completed."),
  });
}
