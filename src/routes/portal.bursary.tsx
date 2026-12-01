import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Wallet, CalendarClock, CheckCircle2, Clock, XCircle, ArrowRight, Send, Inbox, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/portal/bursary")({
  head: () => ({
    meta: [
      { title: "My bursary — Grow-Link Student Portal" },
      { name: "description", content: "Track your bursary funding, next disbursements and authorize monthly payments." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BursaryPage,
});

const CATEGORIES = [
  { key: "accommodation_amount", label: "Accommodation", direct: "provider", hint: "Paid directly to your accommodation provider." },
  { key: "transport_amount", label: "Transport", direct: "student", hint: "Paid directly to you." },
  { key: "books_amount", label: "Books", direct: "student", hint: "Paid directly to you." },
  { key: "living_allowance_amount", label: "Living allowance", direct: "student", hint: "Paid directly to you." },
] as const;

const fmt = (n: number | null | undefined) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const monthISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
const monthLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("en-ZA", { month: "long", year: "numeric" });

function BursaryPage() {
  const qc = useQueryClient();

  const { data: me } = useQuery({
    queryKey: ["portal-me"],
    queryFn: async () => (await supabase.auth.getUser()).data.user,
  });
  const email = me?.email ?? null;

  const { data: student } = useQuery({
    queryKey: ["portal-student", email],
    enabled: !!email,
    queryFn: async () => {
      const { data, error } = await supabase.from("students").select("*").ilike("email", email!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: bursaries = [] } = useQuery({
    queryKey: ["portal-bursaries", student?.id],
    enabled: !!student?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bursaries")
        .select("*, funder:funders(name)")
        .eq("student_id", student!.id)
        .order("academic_year", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const activeBursary = bursaries[0];

  const { data: disbursements = [] } = useQuery({
    queryKey: ["portal-disbursements", student?.id],
    enabled: !!student?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("disbursements")
        .select("*")
        .eq("student_id", student!.id)
        .order("scheduled_for", { ascending: false, nullsFirst: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: requests = [] } = useQuery({
    queryKey: ["portal-disb-requests", student?.id],
    enabled: !!student?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("disbursement_requests")
        .select("*")
        .eq("student_id", student!.id)
        .order("period_month", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const totals = useMemo(() => {
    const paid = disbursements.filter((d) => d.status === "paid").reduce((s, d) => s + Number(d.amount), 0);
    const pending = disbursements.filter((d) => d.status === "pending").reduce((s, d) => s + Number(d.amount), 0);
    const budget = Number(activeBursary?.total_amount ?? 0);
    return { paid, pending, budget, remaining: Math.max(budget - paid, 0) };
  }, [disbursements, activeBursary]);

  const nextPayment = useMemo(() => {
    const upcoming = disbursements
      .filter((d) => d.status === "pending" && d.scheduled_for)
      .sort((a, b) => (a.scheduled_for! > b.scheduled_for! ? 1 : -1))[0];
    return upcoming ?? null;
  }, [disbursements]);

  if (!student) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader className="text-center">
          <Wallet className="mx-auto h-10 w-10 text-primary" />
          <CardTitle>No bursary profile linked</CardTitle>
          <CardDescription>
            We couldn't find a student record for <b>{email}</b>. Ask your bursary officer to confirm your email is on file, then refresh.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl">My bursary</h1>
        <p className="text-sm text-muted-foreground">
          {student.first_name} {student.last_name}
          {activeBursary?.funder?.name ? ` · Funded by ${activeBursary.funder.name}` : ""}
        </p>
      </div>

      {!activeBursary ? (
        <Card><CardContent className="p-6 text-sm text-muted-foreground">You don't have an active bursary on record yet.</CardContent></Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard icon={<Wallet className="h-4 w-4" />} label={`Budget (${activeBursary.academic_year})`} value={fmt(totals.budget)} tone="primary" />
            <StatCard icon={<CheckCircle2 className="h-4 w-4" />} label="Paid out" value={fmt(totals.paid)} tone="success" />
            <StatCard icon={<Clock className="h-4 w-4" />} label="Pending" value={fmt(totals.pending)} tone="warning" />
            <StatCard icon={<ArrowRight className="h-4 w-4" />} label="Remaining" value={fmt(totals.remaining)} />
          </div>

          {/* Next payment */}
          <Card className="border-primary/30 bg-primary/5">
            <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-primary/10 p-2 text-primary"><CalendarClock className="h-5 w-5" /></div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Next scheduled payment</p>
                  {nextPayment ? (
                    <>
                      <p className="mt-1 font-serif text-xl font-semibold">{fmt(Number(nextPayment.amount))}</p>
                      <p className="text-sm text-muted-foreground">
                        {nextPayment.category.replaceAll("_", " ")} · due {new Date(nextPayment.scheduled_for!).toLocaleDateString("en-ZA")}
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-sm text-muted-foreground">No payments scheduled. Submit a monthly request below.</p>
                  )}
                </div>
              </div>
              <RequestDialog student={student} bursary={activeBursary} onDone={() => qc.invalidateQueries({ queryKey: ["portal-disb-requests"] })} />
            </CardContent>
          </Card>

          {/* Funding categories */}
          <Card>
            <CardHeader><CardTitle className="text-lg">Funding breakdown</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {CATEGORIES.map((c) => (
                <div key={c.key} className="rounded-lg border border-border p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">{c.label}</span>
                    <Badge variant="secondary" className="text-xs">
                      {c.direct === "provider" ? "→ Provider" : "→ Student"}
                    </Badge>
                  </div>
                  <p className="mt-1 font-serif text-lg font-semibold">{fmt(Number(activeBursary[c.key as keyof typeof activeBursary] as number | null))}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{c.hint}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Requests history */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Monthly disbursement requests</CardTitle>
              <CardDescription>Each request goes to your funder for authorization. Once approved, payments are processed per your instructions.</CardDescription>
            </CardHeader>
            <CardContent>
              {requests.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
                  <Inbox className="h-8 w-8 opacity-40" />
                  No requests yet. Submit your first monthly request above.
                </div>
              ) : (
                <div className="space-y-2">
                  {requests.map((r) => {
                    const total = Number(r.accommodation_amount) + Number(r.transport_amount) + Number(r.books_amount) + Number(r.living_allowance_amount);
                    return (
                      <div key={r.id} className="flex flex-col gap-2 rounded-lg border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{monthLabel(r.period_month)}</span>
                            <StatusBadge status={r.status} />
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Acc {fmt(Number(r.accommodation_amount))} · Trans {fmt(Number(r.transport_amount))} · Books {fmt(Number(r.books_amount))} · Living {fmt(Number(r.living_allowance_amount))}
                          </p>
                          {r.review_notes && <p className="mt-1 text-xs italic text-muted-foreground">Funder note: {r.review_notes}</p>}
                        </div>
                        <div className="text-right">
                          <p className="font-serif text-lg font-semibold">{fmt(total)}</p>
                          <p className="text-[11px] text-muted-foreground">Submitted {new Date(r.created_at).toLocaleDateString("en-ZA")}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Disbursement history */}
          <Card>
            <CardHeader><CardTitle className="text-lg">Payment history</CardTitle></CardHeader>
            <CardContent>
              {disbursements.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No disbursements recorded yet.</p>
              ) : (
                <div className="divide-y divide-border">
                  {disbursements.map((d) => (
                    <div key={d.id} className="flex items-center justify-between py-3">
                      <div>
                        <p className="text-sm font-medium capitalize">{d.category.replaceAll("_", " ")}</p>
                        <p className="text-xs text-muted-foreground">
                          {d.paid_at ? `Paid ${new Date(d.paid_at).toLocaleDateString("en-ZA")}` :
                           d.scheduled_for ? `Scheduled ${new Date(d.scheduled_for).toLocaleDateString("en-ZA")}` :
                           "—"}
                          {d.reference ? ` · Ref ${d.reference}` : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-medium">{fmt(Number(d.amount))}</p>
                        <StatusBadge status={d.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function StatCard({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: string; tone?: "primary" | "success" | "warning" }) {
  const toneCls =
    tone === "primary" ? "bg-primary/10 text-primary" :
    tone === "success" ? "bg-success-soft text-success-ink" :
    tone === "warning" ? "bg-warning-soft text-warning" :
    "bg-muted text-muted-foreground";
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center gap-2">
          <span className={`inline-flex h-7 w-7 items-center justify-center rounded-md ${toneCls}`}>{icon}</span>
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
        </div>
        <p className="mt-2 font-serif text-xl font-semibold">{value}</p>
      </CardContent>
    </Card>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { cls: string; icon: React.ReactNode }> = {
    pending: { cls: "bg-warning-soft text-warning", icon: <Clock className="h-3 w-3" /> },
    approved: { cls: "bg-success-soft text-success-ink", icon: <CheckCircle2 className="h-3 w-3" /> },
    processed: { cls: "bg-primary/15 text-primary", icon: <CheckCircle2 className="h-3 w-3" /> },
    paid: { cls: "bg-success-soft text-success-ink", icon: <CheckCircle2 className="h-3 w-3" /> },
    rejected: { cls: "bg-destructive-soft text-destructive-soft-foreground", icon: <XCircle className="h-3 w-3" /> },
    failed: { cls: "bg-destructive-soft text-destructive-soft-foreground", icon: <XCircle className="h-3 w-3" /> },
    reversed: { cls: "bg-muted text-foreground", icon: <XCircle className="h-3 w-3" /> },
  };
  const s = map[status] ?? { cls: "bg-muted text-foreground", icon: null };
  return (
    <Badge className={`gap-1 ${s.cls}`}>
      {s.icon}<span className="capitalize">{status}</span>
    </Badge>
  );
}

function RequestDialog({ student, bursary, onDone }: { student: any; bursary: any; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const now = new Date();
  const [period, setPeriod] = useState(monthISO(now).slice(0, 7));
  const [amounts, setAmounts] = useState({
    accommodation_amount: Math.round(Number(bursary.accommodation_amount ?? 0) / 10),
    transport_amount: Math.round(Number(bursary.transport_amount ?? 0) / 10),
    books_amount: Math.round(Number(bursary.books_amount ?? 0) / 10),
    living_allowance_amount: Math.round(Number(bursary.living_allowance_amount ?? 0) / 10),
  });
  const [authProvider, setAuthProvider] = useState(true);
  const [authStudent, setAuthStudent] = useState(true);
  const [signature, setSignature] = useState("");
  const [notes, setNotes] = useState("");

  const total = Object.values(amounts).reduce((a, b) => a + Number(b || 0), 0);

  const submit = useMutation({
    mutationFn: async () => {
      if (!signature.trim()) throw new Error("Type your full name to authorize.");
      if (total <= 0) throw new Error("Enter at least one amount.");
      const { error } = await supabase.from("disbursement_requests").insert({
        bursary_id: bursary.id,
        student_id: student.id,
        period_month: `${period}-01`,
        accommodation_amount: amounts.accommodation_amount || 0,
        transport_amount: amounts.transport_amount || 0,
        books_amount: amounts.books_amount || 0,
        living_allowance_amount: amounts.living_allowance_amount || 0,
        authorize_pay_accommodation_direct: authProvider,
        authorize_pay_student_direct: authStudent,
        authorization_signature: signature.trim(),
        student_notes: notes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Request submitted to funder for authorization.");
      setOpen(false);
      setSignature(""); setNotes("");
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-2"><Send className="h-4 w-4" /> New monthly request</Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Monthly disbursement request</DialogTitle>
          <DialogDescription>Sent to your funder for authorization.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label htmlFor="period">Period</Label>
            <Input id="period" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {CATEGORIES.map((c) => (
              <div key={c.key}>
                <Label className="text-xs">{c.label} <span className="text-muted-foreground">({c.direct === "provider" ? "→ Provider" : "→ Student"})</span></Label>
                <Input
                  type="number" min={0} step="0.01"
                  value={amounts[c.key as keyof typeof amounts]}
                  onChange={(e) => setAmounts((a) => ({ ...a, [c.key]: Number(e.target.value) }))}
                />
              </div>
            ))}
          </div>
          <div className="rounded-md bg-muted p-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Total request</span><span className="font-semibold">{fmt(total)}</span></div>
          </div>
          <div className="space-y-2 rounded-md border border-border p-3">
            <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5" /> Payment authorization
            </p>
            <label className="flex items-start gap-2 text-sm">
              <Checkbox checked={authProvider} onCheckedChange={(v) => setAuthProvider(!!v)} />
              <span>I authorize Grow-Link / the funder to pay <b>accommodation</b> amounts directly to my accommodation provider.</span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <Checkbox checked={authStudent} onCheckedChange={(v) => setAuthStudent(!!v)} />
              <span>I authorize <b>books, transport and living allowance</b> to be paid directly to me.</span>
            </label>
          </div>
          <div>
            <Label htmlFor="sig">E-signature (type your full name)</Label>
            <Input id="sig" value={signature} onChange={(e) => setSignature(e.target.value)} placeholder={`${student.first_name} ${student.last_name}`} />
          </div>
          <div>
            <Label htmlFor="notes">Notes to funder (optional)</Label>
            <Textarea id="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={() => submit.mutate()} disabled={submit.isPending}>
            {submit.isPending ? "Submitting…" : "Submit request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
