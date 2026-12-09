import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { CheckCircle2, XCircle, Send, Inbox, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/admin/disbursement-requests")({
  head: () => ({
    meta: [
      { title: "Disbursement authorizations — Grow-Link Admin" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const fmt = (n: number) =>
  `R ${n.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Page() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<"pending" | "approved" | "processed" | "rejected" | "all">(
    "pending",
  );
  const [reviewing, setReviewing] = useState<{
    id: string;
    action: "approved" | "rejected" | "processed";
  } | null>(null);
  const [notes, setNotes] = useState("");

  const { data: rows = [] } = useQuery({
    queryKey: ["admin-disb-requests", filter],
    queryFn: async () => {
      let q = supabase
        .from("disbursement_requests")
        .select(
          "*, student:students(first_name,last_name,email), bursary:bursaries(academic_year, funder:funders(name))",
        )
        .order("period_month", { ascending: false });
      if (filter !== "all") q = q.eq("status", filter);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });

  const decide = useMutation({
    mutationFn: async ({
      id,
      status,
    }: {
      id: string;
      status: "approved" | "rejected" | "processed";
    }) => {
      const { error } = await supabase
        .from("disbursement_requests")
        .update({ status, review_notes: notes || null, reviewed_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      toast.success(`Request ${v.status}.`);
      setReviewing(null);
      setNotes("");
      qc.invalidateQueries({ queryKey: ["admin-disb-requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div>
      <PageHeader
        title="Disbursement authorizations"
        description="Monthly student-signed requests awaiting funder approval and processing."
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {(["pending", "approved", "processed", "rejected", "all"] as const).map((f) => (
          <Button
            key={f}
            size="sm"
            variant={filter === f ? "default" : "outline"}
            onClick={() => setFilter(f)}
            className="capitalize"
          >
            {f}
          </Button>
        ))}
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-sm text-muted-foreground">
            <Inbox className="h-8 w-8 opacity-40" /> No requests in this state.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => {
            const total =
              Number(r.accommodation_amount) +
              Number(r.transport_amount) +
              Number(r.books_amount) +
              Number(r.living_allowance_amount);
            return (
              <Card key={r.id}>
                <CardContent className="grid gap-4 p-5 md:grid-cols-[1fr_auto] md:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">
                        {r.student?.first_name} {r.student?.last_name}
                      </span>
                      <span className="text-xs text-muted-foreground">{r.student?.email}</span>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Date(r.period_month).toLocaleDateString("en-ZA", {
                        month: "long",
                        year: "numeric",
                      })}
                      {r.bursary?.funder?.name ? ` · Funder: ${r.bursary.funder.name}` : ""}
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                      <SplitCell
                        label="Accommodation"
                        value={Number(r.accommodation_amount)}
                        to="Provider"
                      />
                      <SplitCell
                        label="Transport"
                        value={Number(r.transport_amount)}
                        to="Student"
                      />
                      <SplitCell label="Books" value={Number(r.books_amount)} to="Student" />
                      <SplitCell
                        label="Living"
                        value={Number(r.living_allowance_amount)}
                        to="Student"
                      />
                    </div>
                    <p className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground">
                      <ShieldCheck className="h-3 w-3" /> Signed by{" "}
                      <b className="mx-1">{r.authorization_signature}</b>· Acc→Provider:{" "}
                      {r.authorize_pay_accommodation_direct ? "yes" : "no"}· Student direct:{" "}
                      {r.authorize_pay_student_direct ? "yes" : "no"}
                    </p>
                    {r.student_notes && (
                      <p className="mt-1 text-xs italic text-muted-foreground">
                        Student note: {r.student_notes}
                      </p>
                    )}
                    {r.review_notes && (
                      <p className="mt-1 text-xs italic text-muted-foreground">
                        Review note: {r.review_notes}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <p className="font-serif text-2xl font-semibold text-primary">{fmt(total)}</p>
                    {r.status === "pending" && (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setReviewing({ id: r.id, action: "rejected" });
                          }}
                        >
                          <XCircle className="mr-1 h-4 w-4" /> Reject
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            setReviewing({ id: r.id, action: "approved" });
                          }}
                        >
                          <CheckCircle2 className="mr-1 h-4 w-4" /> Approve
                        </Button>
                      </div>
                    )}
                    {r.status === "approved" && (
                      <Button
                        size="sm"
                        onClick={() => {
                          setReviewing({ id: r.id, action: "processed" });
                        }}
                      >
                        <Send className="mr-1 h-4 w-4" /> Mark processed
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={!!reviewing} onOpenChange={(v) => !v && setReviewing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="capitalize">{reviewing?.action} request</DialogTitle>
          </DialogHeader>
          <Textarea
            placeholder="Optional note for the student…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setReviewing(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!reviewing) return;
                decide.mutate({ id: reviewing.id, status: reviewing.action });
              }}
              disabled={decide.isPending}
            >
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SplitCell({ label, value, to }: { label: string; value: number; to: string }) {
  return (
    <div className="rounded-md border border-border p-2">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="font-medium">{fmt(value)}</p>
      <p className="text-[10px] text-muted-foreground">→ {to}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === "approved"
      ? "bg-success-soft text-success-ink"
      : status === "processed"
        ? "bg-primary/15 text-primary"
        : status === "rejected"
          ? "bg-destructive-soft text-destructive-soft-foreground"
          : "bg-warning-soft text-warning";
  return <Badge className={`capitalize ${cls}`}>{status}</Badge>;
}
