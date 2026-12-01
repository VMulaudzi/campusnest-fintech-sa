import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { listStaffApprovalQueue, type StaffQueueBatch } from "@/lib/staff-approvals.functions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, RefreshCw, ClipboardCheck, AlertTriangle } from "lucide-react";

export const Route = createFileRoute("/staff/")({
  head: () => ({
    meta: [
      { title: "Approvals — Grow-Link staff portal" },
      { name: "description", content: "Review the monthly funded student lists for your institution and approve them." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StaffQueuePage,
});

const rands = (v: number) => `R${v.toLocaleString("en-ZA", { maximumFractionDigits: 0 })}`;

const STATUS_LABELS: Record<string, string> = {
  draft: "Being prepared",
  changes_uploaded: "Changes uploaded",
  validated: "Checked, ready to send for approval",
  under_review: "Under review",
  awaiting_university_approval: "Waiting for your approval",
  university_approved: "Approved",
  funding_loaded: "Funding loaded",
  awaiting_student_release: "Awaiting release to students",
  payment_processing: "Payment processing",
  paid: "Paid",
  reconciled: "Reconciled",
  rejected: "Sent back",
};

function StaffQueuePage() {
  const load = useServerFn(listStaffApprovalQueue);
  const [rows, setRows] = useState<StaffQueueBatch[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    setBusy(true);
    setError(null);
    try {
      setRows(await load({ data: undefined as never }));
    } catch (e: any) {
      setError(e?.message ?? "Could not load your approvals.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const waiting = (rows ?? []).filter((r) => r.awaitingDecision);
  const others = (rows ?? []).filter((r) => !r.awaitingDecision);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold">Funded student approvals</h1>
          <p className="text-sm text-muted-foreground">
            Every month your institution&apos;s funded student list needs a staff approval before any money is released.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={refresh} disabled={busy}>
          {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-1 h-4 w-4" />} Refresh
        </Button>
      </div>

      {error ? (
        <Card className="border-destructive/40">
          <CardContent className="flex items-start gap-2 p-4 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 text-destructive" />
            <span>{error}</span>
          </CardContent>
        </Card>
      ) : null}

      {rows === null ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            There is nothing to approve yet. Once a funded student list is prepared for your institution, it appears here.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <Section title="Waiting for you" empty="Nothing is waiting for your decision right now." rows={waiting} />
          <Section title="Other months" empty="No other funding months yet." rows={others} />
        </div>
      )}
    </div>
  );
}

function Section({ title, rows, empty }: { title: string; rows: StaffQueueBatch[]; empty: string }) {
  return (
    <section className="space-y-3">
      <h2 className="font-serif text-lg font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {rows.map((b) => (
            <Card key={b.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{b.universityName}</CardTitle>
                    <CardDescription>
                      {b.periodLabel}
                      {b.funderName ? ` · ${b.funderName}` : ""} · {b.reference}
                    </CardDescription>
                  </div>
                  <Badge variant={b.awaitingDecision ? "default" : "secondary"}>
                    {STATUS_LABELS[b.status] ?? b.status.replace(/_/g, " ")}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <dl className="grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <dt className="text-muted-foreground">Students</dt>
                    <dd className="font-medium">{b.students}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Lines</dt>
                    <dd className="font-medium">
                      {b.lines}
                      {b.invalidLines ? <span className="text-destructive"> · {b.invalidLines} with errors</span> : null}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Total</dt>
                    <dd className="font-medium">{rands(b.totalAmount)}</dd>
                  </div>
                </dl>
                <Button asChild size="sm">
                  <Link to="/staff/batches/$batchId" params={{ batchId: b.id }}>
                    <ClipboardCheck className="mr-1 h-4 w-4" /> Review students
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
