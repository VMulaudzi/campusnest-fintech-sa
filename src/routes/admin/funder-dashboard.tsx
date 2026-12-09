import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Wallet, HandCoins, Clock, TrendingUp } from "lucide-react";

export const Route = createFileRoute("/admin/funder-dashboard")({
  head: () => ({
    meta: [{ title: "Funder dashboard — Grow-Link Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: FunderDashboard,
});

type BursaryRow = {
  id: string;
  academic_year: number;
  total_amount: number;
  accommodation_amount: number | null;
  transport_amount: number | null;
  books_amount: number | null;
  living_allowance_amount: number | null;
  status: string;
  student_id: string;
  funder_id: string;
  funders: { name: string } | null;
  students: { first_name: string; last_name: string; student_number: string | null } | null;
};

type DisbursementRow = {
  id: string;
  bursary_id: string;
  student_id: string;
  category: string;
  amount: number;
  status: string;
  scheduled_for: string | null;
  paid_at: string | null;
};

type RequestRow = {
  id: string;
  bursary_id: string;
  student_id: string;
  period_month: string;
  status: string;
  accommodation_amount: number;
  transport_amount: number;
  books_amount: number;
  books_amount_dummy?: never;
  living_allowance_amount: number;
  reviewed_at: string | null;
};

const CATEGORIES = ["accommodation", "transport", "books", "living_allowance"] as const;

const money = (n: number) =>
  `R ${Number(n || 0).toLocaleString("en-ZA", { maximumFractionDigits: 0 })}`;

const pct = (part: number, whole: number) => (whole > 0 ? Math.min(100, (part / whole) * 100) : 0);

function useFunderData() {
  const bursaries = useQuery({
    queryKey: ["funder-dash", "bursaries"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bursaries")
        .select(
          "id,academic_year,total_amount,accommodation_amount,transport_amount,books_amount,living_allowance_amount,status,student_id,funder_id,funders(name),students(first_name,last_name,student_number)",
        )
        .order("academic_year", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as BursaryRow[];
    },
  });

  const disbursements = useQuery({
    queryKey: ["funder-dash", "disbursements"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("disbursements")
        .select("id,bursary_id,student_id,category,amount,status,scheduled_for,paid_at")
        .order("scheduled_for", { ascending: false })
        .limit(2000);
      if (error) throw error;
      return (data ?? []) as unknown as DisbursementRow[];
    },
  });

  const requests = useQuery({
    queryKey: ["funder-dash", "requests"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("disbursement_requests")
        .select(
          "id,bursary_id,student_id,period_month,status,accommodation_amount,transport_amount,books_amount,living_allowance_amount,reviewed_at",
        )
        .eq("status", "approved")
        .order("period_month", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as unknown as RequestRow[];
    },
  });

  return { bursaries, disbursements, requests };
}

function Kpi({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card>
      <CardContent className="flex items-start gap-3 p-4">
        <span className="rounded-md bg-primary/10 p-2 text-primary">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="truncate font-serif text-xl font-semibold">{value}</p>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

function FunderDashboard() {
  const { bursaries, disbursements, requests } = useFunderData();
  const [year, setYear] = useState<string>("all");
  const [search, setSearch] = useState("");

  const loading = bursaries.isLoading || disbursements.isLoading || requests.isLoading;
  const error = bursaries.error ?? disbursements.error ?? requests.error;

  const years = useMemo(
    () => [...new Set((bursaries.data ?? []).map((b) => b.academic_year))].sort((a, b) => b - a),
    [bursaries.data],
  );

  const scopedBursaries = useMemo(() => {
    const rows = bursaries.data ?? [];
    return year === "all" ? rows : rows.filter((b) => String(b.academic_year) === year);
  }, [bursaries.data, year]);

  const bursaryIds = useMemo(() => new Set(scopedBursaries.map((b) => b.id)), [scopedBursaries]);

  const scopedDisbursements = useMemo(
    () => (disbursements.data ?? []).filter((d) => bursaryIds.has(d.bursary_id)),
    [disbursements.data, bursaryIds],
  );

  const approvedRequests = useMemo(
    () => (requests.data ?? []).filter((r) => bursaryIds.has(r.bursary_id)),
    [requests.data, bursaryIds],
  );

  const totals = useMemo(() => {
    const committed = scopedBursaries.reduce((s, b) => s + Number(b.total_amount || 0), 0);
    const paid = scopedDisbursements
      .filter((d) => d.status === "paid")
      .reduce((s, d) => s + Number(d.amount || 0), 0);
    const pending = scopedDisbursements
      .filter((d) => d.status === "pending")
      .reduce((s, d) => s + Number(d.amount || 0), 0);
    const failed = scopedDisbursements
      .filter((d) => d.status === "failed" || d.status === "reversed")
      .reduce((s, d) => s + Number(d.amount || 0), 0);
    const approvedValue = approvedRequests.reduce(
      (s, r) =>
        s +
        Number(r.accommodation_amount || 0) +
        Number(r.transport_amount || 0) +
        Number(r.books_amount || 0) +
        Number(r.living_allowance_amount || 0),
      0,
    );
    return {
      committed,
      paid,
      pending,
      failed,
      approvedValue,
      remaining: Math.max(0, committed - paid),
    };
  }, [scopedBursaries, scopedDisbursements, approvedRequests]);

  const byCategory = useMemo(() => {
    return CATEGORIES.map((cat) => {
      const budgetKey = (
        cat === "living_allowance" ? "living_allowance_amount" : `${cat}_amount`
      ) as keyof BursaryRow;
      const budget = scopedBursaries.reduce((s, b) => s + Number((b[budgetKey] as number) || 0), 0);
      const rows = scopedDisbursements.filter((d) => d.category === cat);
      const paid = rows
        .filter((d) => d.status === "paid")
        .reduce((s, d) => s + Number(d.amount || 0), 0);
      const pending = rows
        .filter((d) => d.status === "pending")
        .reduce((s, d) => s + Number(d.amount || 0), 0);
      return { cat, budget, paid, pending };
    });
  }, [scopedBursaries, scopedDisbursements]);

  const perBursary = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedBursaries
      .map((b) => {
        const rows = scopedDisbursements.filter((d) => d.bursary_id === b.id);
        const paid = rows
          .filter((d) => d.status === "paid")
          .reduce((s, d) => s + Number(d.amount || 0), 0);
        const pending = rows
          .filter((d) => d.status === "pending")
          .reduce((s, d) => s + Number(d.amount || 0), 0);
        const approved = approvedRequests.filter((r) => r.bursary_id === b.id).length;
        const student = b.students
          ? `${b.students.first_name} ${b.students.last_name}`
          : "Unnamed student";
        return { b, student, paid, pending, approved, total: Number(b.total_amount || 0) };
      })
      .filter((r) =>
        !q
          ? true
          : r.student.toLowerCase().includes(q) ||
            (r.b.funders?.name ?? "").toLowerCase().includes(q) ||
            (r.b.students?.student_number ?? "").toLowerCase().includes(q),
      )
      .sort((a, b) => pct(a.paid, a.total) - pct(b.paid, b.total));
  }, [scopedBursaries, scopedDisbursements, approvedRequests, search]);

  const studentName = (id: string) => {
    const b = scopedBursaries.find((x) => x.student_id === id);
    return b?.students ? `${b.students.first_name} ${b.students.last_name}` : "Student";
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Funder dashboard"
        description="Track how your committed bursary funding is being disbursed against approved funding opportunities."
      />

      {error && (
        <Card className="border-destructive/40">
          <CardContent className="p-4 text-sm text-destructive">
            Could not load funding data: {(error as Error).message}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Select value={year} onValueChange={setYear}>
          <SelectTrigger className="w-[190px]">
            <SelectValue placeholder="Academic year" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All academic years</SelectItem>
            {years.map((y) => (
              <SelectItem key={y} value={String(y)}>
                {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          placeholder="Search student, number or funder…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full max-w-xs"
        />
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi
            label="Committed funding"
            value={money(totals.committed)}
            hint={`${scopedBursaries.length} bursaries`}
            icon={HandCoins}
          />
          <Kpi
            label="Disbursed to date"
            value={money(totals.paid)}
            hint={`${pct(totals.paid, totals.committed).toFixed(0)}% of commitment`}
            icon={Wallet}
          />
          <Kpi
            label="Scheduled / pending"
            value={money(totals.pending)}
            hint={
              totals.failed > 0 ? `${money(totals.failed)} failed or reversed` : "No failed payouts"
            }
            icon={Clock}
          />
          <Kpi
            label="Approved opportunities"
            value={money(totals.approvedValue)}
            hint={`${approvedRequests.length} approved requests`}
            icon={TrendingUp}
          />
        </div>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Disbursement against commitment</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <div className="mb-1 flex items-center justify-between text-sm">
              <span className="font-medium">Overall</span>
              <span className="text-muted-foreground">
                {money(totals.paid)} of {money(totals.committed)} · {money(totals.remaining)}{" "}
                remaining
              </span>
            </div>
            <Progress value={pct(totals.paid, totals.committed)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {byCategory.map((c) => (
              <div key={c.cat}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="capitalize">{c.cat.replaceAll("_", " ")}</span>
                  <span className="text-muted-foreground">
                    {money(c.paid)} / {money(c.budget)}
                    {c.pending > 0 ? ` · ${money(c.pending)} pending` : ""}
                  </span>
                </div>
                <Progress value={pct(c.paid, c.budget)} />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Bursaries by disbursement progress</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Funder</TableHead>
                <TableHead>Year</TableHead>
                <TableHead className="text-right">Committed</TableHead>
                <TableHead className="text-right">Disbursed</TableHead>
                <TableHead className="w-[180px]">Progress</TableHead>
                <TableHead className="text-right">Approved reqs</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {perBursary.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                    {loading ? "Loading bursaries…" : "No bursaries match this view."}
                  </TableCell>
                </TableRow>
              )}
              {perBursary.map((r) => (
                <TableRow key={r.b.id}>
                  <TableCell className="font-medium">
                    {r.student}
                    {r.b.students?.student_number && (
                      <span className="block text-xs text-muted-foreground">
                        {r.b.students.student_number}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>{r.b.funders?.name ?? "—"}</TableCell>
                  <TableCell>{r.b.academic_year}</TableCell>
                  <TableCell className="text-right">{money(r.total)}</TableCell>
                  <TableCell className="text-right">
                    {money(r.paid)}
                    {r.pending > 0 && (
                      <span className="block text-xs text-muted-foreground">
                        {money(r.pending)} pending
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Progress value={pct(r.paid, r.total)} className="h-2" />
                      <span className="w-10 shrink-0 text-right text-xs text-muted-foreground">
                        {pct(r.paid, r.total).toFixed(0)}%
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right">{r.approved}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Approved opportunities awaiting payout</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Period</TableHead>
                <TableHead className="text-right">Accommodation</TableHead>
                <TableHead className="text-right">Transport</TableHead>
                <TableHead className="text-right">Books</TableHead>
                <TableHead className="text-right">Living</TableHead>
                <TableHead className="text-right">Total approved</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {approvedRequests.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                    {loading
                      ? "Loading approved requests…"
                      : "No approved funding requests for this period."}
                  </TableCell>
                </TableRow>
              )}
              {approvedRequests.map((r) => {
                const total =
                  Number(r.accommodation_amount || 0) +
                  Number(r.transport_amount || 0) +
                  Number(r.books_amount || 0) +
                  Number(r.living_allowance_amount || 0);
                return (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{studentName(r.student_id)}</TableCell>
                    <TableCell>
                      {new Date(r.period_month).toLocaleDateString("en-ZA", {
                        month: "short",
                        year: "numeric",
                      })}
                    </TableCell>
                    <TableCell className="text-right">{money(r.accommodation_amount)}</TableCell>
                    <TableCell className="text-right">{money(r.transport_amount)}</TableCell>
                    <TableCell className="text-right">{money(r.books_amount)}</TableCell>
                    <TableCell className="text-right">{money(r.living_allowance_amount)}</TableCell>
                    <TableCell className="text-right font-medium">{money(total)}</TableCell>
                    <TableCell>
                      <Badge className="bg-success-soft text-success-ink">approved</Badge>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
