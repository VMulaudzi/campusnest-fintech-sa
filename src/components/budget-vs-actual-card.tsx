import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, CheckCircle2, Download, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { downloadCSV } from "@/lib/table-export";
import type { MonthPoint } from "@/lib/building-noi.functions";
import {
  deleteBuildingBudget, listBuildingBudgets, replicateBuildingBudget, upsertBuildingBudget,
} from "@/lib/building-budget.functions";

const money = (v: number | null | undefined) =>
  `R ${Number(v ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const r2 = (n: number) => Math.round(n * 100) / 100;
const varPct = (actual: number, budget: number) => (budget > 0 ? Math.round(((actual - budget) / budget) * 1000) / 10 : null);

type FormState = {
  id?: string;
  month: string;
  budgetIncome: string;
  budgetExpense: string;
  thresholdPct: string;
  notes: string;
  repeat: string;
};

const emptyForm = (month: string, threshold: number): FormState => ({
  month,
  budgetIncome: "",
  budgetExpense: "",
  thresholdPct: String(threshold),
  notes: "",
  repeat: "1",
});

export function BudgetVsActualCard({
  months,
  accommodationId,
  accommodationName,
}: {
  months: MonthPoint[];
  accommodationId: string | undefined;
  accommodationName: string;
}) {
  const qc = useQueryClient();
  const [threshold, setThreshold] = useState(10);
  const [open, setOpen] = useState(false);
  const thisMonth = new Date().toISOString().slice(0, 7);
  const [form, setForm] = useState<FormState>(emptyForm(thisMonth, 10));

  const since = months[0]?.month;
  const listFn = useServerFn(listBuildingBudgets);
  const upsertFn = useServerFn(upsertBuildingBudget);
  const repeatFn = useServerFn(replicateBuildingBudget);
  const deleteFn = useServerFn(deleteBuildingBudget);

  const budgetsQ = useQuery({
    queryKey: ["building-budgets", accommodationId ?? "all", since],
    queryFn: () => listFn({ data: { accommodationId, since } }),
    enabled: Boolean(since),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["building-budgets"] });

  const saveM = useMutation({
    mutationFn: async () => {
      if (!accommodationId) throw new Error("Pick a single residence before setting a budget");
      const payload = {
        accommodationId,
        month: form.month,
        budgetIncome: Number(form.budgetIncome) || 0,
        budgetExpense: Number(form.budgetExpense) || 0,
        thresholdPct: Number(form.thresholdPct) || 0,
      };
      const repeat = Math.max(1, Number(form.repeat) || 1);
      if (repeat > 1) return repeatFn({ data: { ...payload, count: repeat } });
      return upsertFn({ data: { ...payload, notes: form.notes } });
    },
    onSuccess: () => {
      toast.success("Budget saved");
      setOpen(false);
      invalidate();
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not save budget"),
  });

  const deleteM = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Budget removed");
      invalidate();
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not remove budget"),
  });

  // aggregate budgets by month (a portfolio view sums every visible building)
  const budgetByMonth = useMemo(() => {
    const map = new Map<string, { income: number; expense: number; threshold: number; ids: string[]; notes: string[] }>();
    for (const b of budgetsQ.data ?? []) {
      const cur = map.get(b.month) ?? { income: 0, expense: 0, threshold: b.threshold_pct, ids: [], notes: [] };
      cur.income += b.budget_income;
      cur.expense += b.budget_expense;
      cur.threshold = Math.min(cur.threshold, b.threshold_pct);
      cur.ids.push(b.id);
      if (b.notes) cur.notes.push(b.notes);
      map.set(b.month, cur);
    }
    return map;
  }, [budgetsQ.data]);

  const rows = useMemo(
    () =>
      months.map((m) => {
        const b = budgetByMonth.get(m.month);
        const budgetIncome = b?.income ?? 0;
        const budgetExpense = b?.expense ?? 0;
        const budgetNoi = r2(budgetIncome - budgetExpense);
        const limit = b?.threshold ?? threshold;
        const incomeVar = varPct(m.income, budgetIncome);
        const expenseVar = varPct(m.expense, budgetExpense);
        // adverse = income short of budget, or expenses over budget
        const breaches: string[] = [];
        if (incomeVar != null && incomeVar < -limit) breaches.push(`Income ${Math.abs(incomeVar)}% under budget`);
        if (expenseVar != null && expenseVar > limit) breaches.push(`Expenses ${expenseVar}% over budget`);
        return {
          month: m.month,
          hasBudget: Boolean(b),
          budgetIncome,
          budgetExpense,
          budgetNoi,
          actualIncome: m.income,
          actualExpense: m.expense,
          actualNoi: m.noi,
          incomeVarR: r2(m.income - budgetIncome),
          expenseVarR: r2(m.expense - budgetExpense),
          noiVarR: r2(m.noi - budgetNoi),
          incomeVar,
          expenseVar,
          limit,
          breaches,
          ids: b?.ids ?? [],
          notes: b?.notes.join(" · ") ?? "",
        };
      }),
    [months, budgetByMonth, threshold],
  );

  const tracked = rows.filter((r) => r.hasBudget);
  const alerts = tracked.filter((r) => r.breaches.length > 0);
  const totals = useMemo(() => {
    const sum = (k: "budgetIncome" | "budgetExpense" | "actualIncome" | "actualExpense") =>
      r2(tracked.reduce((s, r) => s + r[k], 0));
    return {
      budgetIncome: sum("budgetIncome"),
      budgetExpense: sum("budgetExpense"),
      actualIncome: sum("actualIncome"),
      actualExpense: sum("actualExpense"),
    };
  }, [tracked]);

  const openNew = () => {
    setForm(emptyForm(thisMonth, threshold));
    setOpen(true);
  };
  const openEdit = (row: (typeof rows)[number]) => {
    setForm({
      month: row.month,
      budgetIncome: String(row.budgetIncome || ""),
      budgetExpense: String(row.budgetExpense || ""),
      thresholdPct: String(row.limit),
      notes: row.notes,
      repeat: "1",
    });
    setOpen(true);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Budget vs actual — {accommodationName}</CardTitle>
            <CardDescription>
              Set a monthly income and expense budget per residence, then track how actual performance varies against it.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-36">
              <Label className="text-xs">Alert threshold</Label>
              <div className="flex items-center gap-1">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={threshold}
                  onChange={(e) => setThreshold(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                />
                <span className="text-sm text-muted-foreground">%</span>
              </div>
            </div>
            <Button
              variant="outline"
              onClick={() =>
                downloadCSV("budget-vs-actual", rows, [
                  { header: "Month", value: (r) => r.month },
                  { header: "Budget income", value: (r) => r.budgetIncome },
                  { header: "Actual income", value: (r) => r.actualIncome },
                  { header: "Income variance R", value: (r) => r.incomeVarR },
                  { header: "Income variance %", value: (r) => r.incomeVar ?? "" },
                  { header: "Budget expenses", value: (r) => r.budgetExpense },
                  { header: "Actual expenses", value: (r) => r.actualExpense },
                  { header: "Expense variance R", value: (r) => r.expenseVarR },
                  { header: "Expense variance %", value: (r) => r.expenseVar ?? "" },
                  { header: "Budget NOI", value: (r) => r.budgetNoi },
                  { header: "Actual NOI", value: (r) => r.actualNoi },
                  { header: "NOI variance R", value: (r) => r.noiVarR },
                  { header: "Threshold %", value: (r) => r.limit },
                  { header: "Alerts", value: (r) => r.breaches.join("; ") },
                ])
              }
            >
              <Download className="mr-2 h-4 w-4" /> Export
            </Button>
            <Button onClick={openNew} disabled={!accommodationId}>
              <Plus className="mr-2 h-4 w-4" /> Set budget
            </Button>
          </div>
        </CardHeader>
        {!accommodationId && (
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Showing combined budgets for every residence you can see. Pick a single residence above to capture or edit a budget.
            </p>
          </CardContent>
        )}
      </Card>

      <Card className={alerts.length ? "border-destructive/50" : undefined}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            {alerts.length ? <AlertTriangle className="h-4 w-4 text-destructive" /> : <CheckCircle2 className="h-4 w-4 text-success-ink" />}
            Variance alerts
            {alerts.length > 0 && <Badge variant="destructive">{alerts.length}</Badge>}
          </CardTitle>
          <CardDescription>
            Months where income fell short or expenses ran over budget by more than the threshold.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {budgetsQ.isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : !tracked.length ? (
            <p className="text-sm text-muted-foreground">No budgets captured for this period yet.</p>
          ) : !alerts.length ? (
            <p className="text-sm text-muted-foreground">Every budgeted month is within {threshold}% of plan.</p>
          ) : (
            <ul className="space-y-2">
              {alerts.map((a) => (
                <li key={a.month} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3">
                  <div>
                    <p className="font-medium">{a.month}</p>
                    <p className="text-sm text-muted-foreground">{a.breaches.join(" · ")}</p>
                  </div>
                  <div className="text-right text-sm">
                    <p className="text-muted-foreground">NOI vs budget</p>
                    <p className={a.noiVarR >= 0 ? "font-medium text-success-ink" : "font-medium text-destructive"}>
                      {a.noiVarR >= 0 ? "+" : ""}{money(a.noiVarR)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Budgeted income" value={money(totals.budgetIncome)} sub={`Actual ${money(totals.actualIncome)}`} />
        <Stat label="Budgeted expenses" value={money(totals.budgetExpense)} sub={`Actual ${money(totals.actualExpense)}`} />
        <Stat
          label="Income variance"
          value={money(r2(totals.actualIncome - totals.budgetIncome))}
          sub={`${varPct(totals.actualIncome, totals.budgetIncome) ?? "—"}% vs budget`}
          tone={totals.actualIncome >= totals.budgetIncome ? "up" : "down"}
        />
        <Stat
          label="Expense variance"
          value={money(r2(totals.actualExpense - totals.budgetExpense))}
          sub={`${varPct(totals.actualExpense, totals.budgetExpense) ?? "—"}% vs budget`}
          tone={totals.actualExpense <= totals.budgetExpense ? "up" : "down"}
        />
      </div>

      {tracked.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Budget vs actual by month</CardTitle>
          </CardHeader>
          <CardContent className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tracked}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="month" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip formatter={(v: number) => money(v)} />
                <Legend />
                <Bar dataKey="budgetIncome" name="Budget income" fill="color-mix(in oklab, var(--primary) 40%, transparent)" />
                <Bar dataKey="actualIncome" name="Actual income" fill="var(--primary)" />
                <Bar dataKey="budgetExpense" name="Budget expenses" fill="color-mix(in oklab, var(--destructive) 35%, transparent)" />
                <Bar dataKey="actualExpense" name="Actual expenses" fill="var(--destructive)" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Monthly variances</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead className="text-right">Income (budget / actual)</TableHead>
                <TableHead className="text-right">Variance</TableHead>
                <TableHead className="text-right">Expenses (budget / actual)</TableHead>
                <TableHead className="text-right">Variance</TableHead>
                <TableHead className="text-right">NOI variance</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.month} className={r.breaches.length ? "bg-destructive/5" : undefined}>
                  <TableCell className="font-medium">{r.month}</TableCell>
                  <TableCell className="text-right text-sm">
                    {r.hasBudget ? `${money(r.budgetIncome)} / ${money(r.actualIncome)}` : `— / ${money(r.actualIncome)}`}
                  </TableCell>
                  <TableCell className={`text-right text-sm ${r.incomeVarR >= 0 ? "text-success-ink" : "text-destructive"}`}>
                    {r.hasBudget ? `${r.incomeVarR >= 0 ? "+" : ""}${money(r.incomeVarR)}${r.incomeVar == null ? "" : ` (${r.incomeVar}%)`}` : "—"}
                  </TableCell>
                  <TableCell className="text-right text-sm">
                    {r.hasBudget ? `${money(r.budgetExpense)} / ${money(r.actualExpense)}` : `— / ${money(r.actualExpense)}`}
                  </TableCell>
                  <TableCell className={`text-right text-sm ${r.expenseVarR <= 0 ? "text-success-ink" : "text-destructive"}`}>
                    {r.hasBudget ? `${r.expenseVarR >= 0 ? "+" : ""}${money(r.expenseVarR)}${r.expenseVar == null ? "" : ` (${r.expenseVar}%)`}` : "—"}
                  </TableCell>
                  <TableCell className={`text-right text-sm ${r.noiVarR >= 0 ? "text-success-ink" : "text-destructive"}`}>
                    {r.hasBudget ? `${r.noiVarR >= 0 ? "+" : ""}${money(r.noiVarR)}` : "—"}
                  </TableCell>
                  <TableCell>
                    {!r.hasBudget ? (
                      <Badge variant="outline">No budget</Badge>
                    ) : r.breaches.length ? (
                      <Badge variant="destructive">Over threshold</Badge>
                    ) : (
                      <Badge variant="secondary">On track</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="icon" variant="ghost" onClick={() => openEdit(r)} disabled={!accommodationId} aria-label={`Edit budget for ${r.month}`}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      {r.ids.length === 1 && (
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => deleteM.mutate(r.ids[0]!)}
                          aria-label={`Delete budget for ${r.month}`}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Monthly budget</DialogTitle>
            <DialogDescription>Budget figures for {accommodationName}.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <Label>Month</Label>
                <Input type="month" value={form.month} onChange={(e) => setForm((f) => ({ ...f, month: e.target.value }))} />
              </div>
              <div>
                <Label>Apply to how many months</Label>
                <Input type="number" min={1} max={24} value={form.repeat} onChange={(e) => setForm((f) => ({ ...f, repeat: e.target.value }))} />
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <Label>Budgeted income (R)</Label>
                <Input type="number" min={0} value={form.budgetIncome} onChange={(e) => setForm((f) => ({ ...f, budgetIncome: e.target.value }))} />
              </div>
              <div>
                <Label>Budgeted expenses (R)</Label>
                <Input type="number" min={0} value={form.budgetExpense} onChange={(e) => setForm((f) => ({ ...f, budgetExpense: e.target.value }))} />
              </div>
            </div>
            <div>
              <Label>Alert threshold (%)</Label>
              <Input type="number" min={0} max={100} value={form.thresholdPct} onChange={(e) => setForm((f) => ({ ...f, thresholdPct: e.target.value }))} />
            </div>
            <div>
              <Label>Notes</Label>
              <Textarea rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => saveM.mutate()} disabled={saveM.isPending}>
              {saveM.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save budget
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "up" | "down" }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-semibold">{value}</p>
        <p className={`text-xs ${tone === "up" ? "text-success-ink" : tone === "down" ? "text-destructive" : "text-muted-foreground"}`}>{sub}</p>
      </CardContent>
    </Card>
  );
}
