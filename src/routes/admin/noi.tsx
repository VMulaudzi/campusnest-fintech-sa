import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Brain, Building2, Download, Loader2, Paperclip, Plus, Sparkles, Trash2, TrendingUp } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NoiScenarioCard } from "@/components/noi-scenario-card";
import { BudgetVsActualCard } from "@/components/budget-vs-actual-card";
import { NoiDecisionBriefCard } from "@/components/noi-decision-brief-card";
import { EntryForm, FinanceCaptureCard } from "@/components/finance-capture-card";
import { categoryLabel, EXPENSE_CATEGORIES as BASE_EXPENSE, INCOME_CATEGORIES as BASE_INCOME } from "@/lib/finance-categories";

import { computeNoiExplain } from "@/lib/noi-explain";


import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { downloadCSV } from "@/lib/table-export";
import { NoiDrilldownDialog, type DrilldownScope } from "@/components/noi-drilldown-dialog";
import { analyseNoi, getBuildingNoi, type NoiResult } from "@/lib/building-noi.functions";

export const Route = createFileRoute("/admin/noi")({
  head: () => ({
    meta: [
      { title: "Building net operating income — Grow-Link Admin" },
      { name: "description", content: "Capture building income and expenses, track NOI and operating cost ratios over time, and run Forecasts." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const money = (v: number | null | undefined) =>
  `R ${Number(v ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const pct = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v * 1000) / 10}%`);

/** Built-in categories plus any "Other" items already created for these buildings. */
function withCustom(base: readonly string[], used: string[]): string[] {
  const extra = [...new Set(used.filter((c) => c && c !== "other" && !base.includes(c)))].sort();
  return [...base, ...extra];
}

async function openInvoice(path: string) {
  const { data, error } = await supabase.storage.from("finance-invoices").createSignedUrl(path, 300);
  if (error || !data?.signedUrl) {
    toast.error("Could not open the invoice");
    return;
  }
  window.open(data.signedUrl, "_blank", "noopener,noreferrer");
}

function Page() {
  const qc = useQueryClient();
  const [accommodationId, setAccommodationId] = useState<string>("all");
  const [months, setMonths] = useState<string>("24");

  const noiFn = useServerFn(getBuildingNoi);
  const analyseFn = useServerFn(analyseNoi);

  const accQ = useQuery({
    queryKey: ["noi-accommodations"],
    queryFn: async () => {
      const { data, error } = await supabase.from("accommodations").select("id, name").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const noiQ = useQuery({
    queryKey: ["building-noi", accommodationId, months],
    queryFn: async () =>
      (await noiFn({
        data: { accommodationId: accommodationId === "all" ? undefined : accommodationId, months: Number(months) },
      })) as NoiResult,
  });

  const entriesQ = useQuery({
    queryKey: ["finance-entries", accommodationId],
    queryFn: async () => {
      let q = supabase
        .from("building_finance_entries")
        .select("id, accommodation_id, entry_date, direction, category, amount, description, invoice_path, accommodations(name)")
        .order("entry_date", { ascending: false })
        .limit(300);
      if (accommodationId !== "all") q = q.eq("accommodation_id", accommodationId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as Array<{
        id: string; accommodation_id: string; entry_date: string; direction: string;
        category: string; amount: number; description: string | null; invoice_path: string | null;
        accommodations: { name: string } | null;
      }>;
    },
  });

  const analysis = useMutation({
    mutationFn: async () => {
      const d = noiQ.data;
      if (!d) throw new Error("No data loaded yet");
      const res = await analyseFn({
        data: {
          payload: {
            building: d.building.name,
            totals: d.totals,
            months: d.months,
            seasonality: d.seasonality.filter((s) => s.samples > 0),
            years: d.years,
            expenseByCategory: d.expenseByCategory,
            forecast: d.forecast,
            explainability: computeNoiExplain(d),
          },
        },
      });
      return res.analysis;
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const incomeCategories = useMemo(
    () => withCustom(BASE_INCOME, (entriesQ.data ?? []).filter((e) => e.direction === "income").map((e) => e.category)),
    [entriesQ.data],
  );
  const expenseCategories = useMemo(
    () => withCustom(BASE_EXPENSE, (entriesQ.data ?? []).filter((e) => e.direction !== "income").map((e) => e.category)),
    [entriesQ.data],
  );

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("building_finance_entries").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Entry removed");
      void qc.invalidateQueries({ queryKey: ["finance-entries"] });
      void qc.invalidateQueries({ queryKey: ["building-noi"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const d = noiQ.data;
  const combined = useMemo(() => {
    if (!d) return [];
    return [
      ...d.months.map((m) => ({ ...m, kind: "actual" as const })),
      ...d.forecast.map((f) => ({ month: f.month, income: f.income, expense: f.expense, noi: f.noi, opexRatio: f.income > 0 ? f.expense / f.income : null, kind: "forecast" as const })),
    ];
  }, [d]);

  const costliest = useMemo(() => {
    if (!d) return null;
    const withData = d.seasonality.filter((s) => s.samples > 0);
    if (!withData.length) return null;
    return withData.reduce((a, b) => (b.avgExpense > a.avgExpense ? b : a));
  }, [d]);

  const [drill, setDrill] = useState<DrilldownScope | null>(null);
  const scopeId = accommodationId === "all" ? undefined : accommodationId;
  const actualMonths = useMemo(() => new Set((d?.months ?? []).map((m) => m.month)), [d]);

  const openMonth = (month?: string | number | null) => {
    const key = String(month ?? "");
    if (!/^\d{4}-\d{2}$/.test(key)) return;
    if (!actualMonths.has(key)) {
      toast.info("That point is a projection — open an actual month to see the underlying invoices and job costs.");
      return;
    }
    setDrill({
      title: `Records for ${key}`,
      subtitle: "Every rent invoice, maintenance job cost and captured entry counted in this month.",
      months: [key],
    });
  };

  const openCalendarMonth = (monthIndex: number, label: string) => {
    const months = (d?.months ?? []).map((m) => m.month).filter((m) => Number(m.slice(5, 7)) === monthIndex);
    if (!months.length) return;
    setDrill({ title: `Every ${label} in this period`, subtitle: months.join(", "), months });
  };

  const openYear = (year: string) => {
    const months = (d?.months ?? []).map((m) => m.month).filter((m) => m.startsWith(year));
    if (!months.length) return;
    setDrill({ title: `Records for ${year}`, subtitle: `${months.length} month${months.length > 1 ? "s" : ""} of underlying records.`, months });
  };

  const openCategory = (category: string) => {
    const months = (d?.months ?? []).map((m) => m.month);
    if (!months.length) return;
    setDrill({ title: `Expenses in “${category}”`, subtitle: "Underlying maintenance jobs and captured expense entries.", months, category, direction: "expense" });
  };

  return (
    <div className="p-4 sm:p-6">
      <PageHeader
        title="Income, expenses & NOI"
        description="Capture building income and operating costs, track net operating income and cost ratios over time, and forecast ahead."
        actions={
          <>
            <EntryDialog
              accommodations={accQ.data ?? []}
              defaultAccommodation={accommodationId === "all" ? "" : accommodationId}
              incomeCategories={incomeCategories}
              expenseCategories={expenseCategories}
            />
            <Button
              variant="outline"
              onClick={() =>
                d &&
                downloadCSV("building-noi", combined, [
                  { header: "Month", value: (r) => r.month },
                  { header: "Type", value: (r) => r.kind },
                  { header: "Income", value: (r) => r.income },
                  { header: "Expense", value: (r) => r.expense },
                  { header: "NOI", value: (r) => r.noi },
                  { header: "Opex ratio", value: (r) => (r.opexRatio == null ? "" : Math.round(r.opexRatio * 1000) / 10) },
                ])
              }
              disabled={!d}
            >
              <Download className="mr-2 h-4 w-4" /> Export CSV
            </Button>
          </>
        }
      />

      <div className="mb-6 flex flex-wrap items-end gap-3">
        <div className="min-w-56">
          <Label className="text-xs">Building</Label>
          <Select value={accommodationId} onValueChange={setAccommodationId}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All visible residences</SelectItem>
              {(accQ.data ?? []).map((a) => (
                <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-40">
          <Label className="text-xs">Period</Label>
          <Select value={months} onValueChange={setMonths}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="12">Last 12 months</SelectItem>
              <SelectItem value="24">Last 24 months</SelectItem>
              <SelectItem value="36">Last 3 years</SelectItem>
              <SelectItem value="60">Last 5 years</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {noiQ.isFetching && <Loader2 className="mb-2 h-4 w-4 animate-spin text-muted-foreground" />}
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Total income" value={money(d?.totals.income)} icon={<TrendingUp className="h-4 w-4" />} />
        <Kpi label="Operating expenses" value={money(d?.totals.expense)} icon={<Building2 className="h-4 w-4" />} />
        <Kpi label="Net operating income" value={money(d?.totals.noi)} icon={<Sparkles className="h-4 w-4" />} />
        <Kpi label="Operating expense ratio" value={pct(d?.totals.opexRatio)} icon={<Brain className="h-4 w-4" />} />
      </div>

      <Tabs defaultValue="trend">
        <TabsList className="flex-wrap">
          <TabsTrigger value="trend">Trend & NOI</TabsTrigger>
          <TabsTrigger value="seasonality">Costly months</TabsTrigger>
          <TabsTrigger value="years">Year on year</TabsTrigger>
          <TabsTrigger value="forecast">Forecast</TabsTrigger>
          <TabsTrigger value="scenario">Scenario planning</TabsTrigger>
          <TabsTrigger value="budget">Budget vs actual</TabsTrigger>
          <TabsTrigger value="capture">Add income & expenses</TabsTrigger>
          <TabsTrigger value="entries">Entries</TabsTrigger>
        </TabsList>

        <TabsContent value="capture" className="mt-4">
          <FinanceCaptureCard
            accommodations={accQ.data ?? []}
            defaultAccommodation={accommodationId === "all" ? "" : accommodationId}
            incomeCategories={incomeCategories}
            expenseCategories={expenseCategories}
            baseIncome={d?.totals.income ?? 0}
            baseExpense={d?.totals.expense ?? 0}
            scopeLabel={d?.building.name ?? "All visible residences"}
          />

        </TabsContent>

        <TabsContent value="scenario" className="mt-4">
          <NoiScenarioCard data={d} />
        </TabsContent>


        <TabsContent value="budget" className="mt-4">
          <BudgetVsActualCard
            months={d?.months ?? []}
            accommodationId={accommodationId === "all" ? undefined : accommodationId}
            accommodationName={d?.building.name ?? "All visible residences"}
          />
        </TabsContent>



        <TabsContent value="trend" className="mt-4 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Income vs operating expenses</CardTitle>
              <CardDescription>Rent invoices and captured income against maintenance costs and captured expenses. Click a month to see the underlying records.</CardDescription>
            </CardHeader>
            <CardContent className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={d?.months ?? []} className="cursor-pointer" onClick={(s) => openMonth((s as { activeLabel?: string } | null)?.activeLabel)}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="month" fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip formatter={(v: number) => money(v)} />
                  <Legend />
                  <Bar dataKey="income" name="Income" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expense" name="Expenses" fill="var(--destructive)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>NOI and operating expense ratio</CardTitle>
              <CardDescription>Ratio above 100% means the building spent more than it earned that month. Click a month to drill into the invoices and job costs behind the ratio.</CardDescription>
            </CardHeader>
            <CardContent className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={(d?.months ?? []).map((m) => ({ ...m, ratio: m.opexRatio == null ? null : Math.round(m.opexRatio * 1000) / 10 }))}
                  className="cursor-pointer"
                  onClick={(s) => openMonth((s as { activeLabel?: string } | null)?.activeLabel)}
                >
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="month" fontSize={11} />
                  <YAxis yAxisId="l" fontSize={11} />
                  <YAxis yAxisId="r" orientation="right" fontSize={11} unit="%" />
                  <Tooltip />
                  <Legend />
                  <Line yAxisId="l" type="monotone" dataKey="noi" name="NOI (R)" stroke="var(--primary)" strokeWidth={2} dot={false} />
                  <Line yAxisId="r" type="monotone" dataKey="ratio" name="Opex ratio (%)" stroke="var(--muted-foreground)" strokeDasharray="4 4" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Top expense categories</CardTitle>
              <CardDescription>Click a category to list the maintenance jobs and captured expenses it came from.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Category</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">Share of opex</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {(d?.expenseByCategory ?? []).map((c) => (
                    <TableRow key={c.category} className="cursor-pointer" onClick={() => openCategory(c.category)}>
                      <TableCell className="capitalize underline-offset-4 hover:underline">{c.category}</TableCell>
                      <TableCell className="text-right">{money(c.total)}</TableCell>
                      <TableCell className="text-right">{d && d.totals.expense > 0 ? pct(c.total / d.totals.expense) : "—"}</TableCell>
                    </TableRow>
                  ))}
                  {!d?.expenseByCategory.length && (
                    <TableRow><TableCell colSpan={3} className="text-muted-foreground">No expenses captured for this period yet.</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

        </TabsContent>

        <TabsContent value="seasonality" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Which calendar months cost the most</CardTitle>
              <CardDescription>
                {costliest
                  ? `${costliest.label} is the most expensive month on average (${money(costliest.avgExpense)} across ${costliest.samples} year${costliest.samples > 1 ? "s" : ""}).`
                  : "Capture a few months of costs to reveal seasonality."}
              </CardDescription>
            </CardHeader>
            <CardContent className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={d?.seasonality ?? []}
                  className="cursor-pointer"
                  onClick={(s) => {
                    const label = (s as { activeLabel?: string } | null)?.activeLabel;
                    const point = (d?.seasonality ?? []).find((x) => x.label === label);
                    if (point) openCalendarMonth(point.monthIndex, point.label);
                  }}
                >

                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="label" fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip formatter={(v: number) => money(v)} />
                  <Legend />
                  <Bar dataKey="avgExpense" name="Avg expenses" fill="var(--destructive)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="avgNoi" name="Avg NOI" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="years" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Year on year performance</CardTitle>
              <CardDescription>Click a year to open every invoice and maintenance cost counted in it.</CardDescription>
            </CardHeader>

            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Year</TableHead><TableHead className="text-right">Income</TableHead>
                    <TableHead className="text-right">Expenses</TableHead><TableHead className="text-right">NOI</TableHead>
                    <TableHead className="text-right">Opex ratio</TableHead><TableHead className="text-right">NOI margin</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(d?.years ?? []).map((y) => (
                    <TableRow key={y.year} className="cursor-pointer" onClick={() => openYear(y.year)}>
                      <TableCell className="font-medium underline-offset-4 hover:underline">{y.year}</TableCell>

                      <TableCell className="text-right">{money(y.income)}</TableCell>
                      <TableCell className="text-right">{money(y.expense)}</TableCell>
                      <TableCell className="text-right">{money(y.noi)}</TableCell>
                      <TableCell className="text-right">{pct(y.opexRatio)}</TableCell>
                      <TableCell className="text-right">{pct(y.margin)}</TableCell>
                    </TableRow>
                  ))}
                  {!d?.years.length && <TableRow><TableCell colSpan={6} className="text-muted-foreground">No data yet.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="forecast" className="mt-4 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>12-month projection</CardTitle>
              <CardDescription>Trend and seasonality model built from your captured history. Click an actual (historic) month to see the records that trained the projection.</CardDescription>
            </CardHeader>
            <CardContent className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={combined} className="cursor-pointer" onClick={(s) => openMonth((s as { activeLabel?: string } | null)?.activeLabel)}>

                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="month" fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip formatter={(v: number) => money(v)} />
                  <Legend />
                  <Area type="monotone" dataKey="income" name="Income" stroke="var(--primary)" fill="color-mix(in oklab, var(--primary) 15%, transparent)" />
                  <Area type="monotone" dataKey="expense" name="Expenses" stroke="var(--destructive)" fill="color-mix(in oklab, var(--destructive) 12%, transparent)" />
                  <Line type="monotone" dataKey="noi" name="NOI" stroke="var(--foreground)" dot={false} />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
          <NoiDecisionBriefCard
            data={d}
            analysis={analysis.data}
            isPending={analysis.isPending}
            onRun={() => analysis.mutate()}
          />
        </TabsContent>

        <TabsContent value="entries" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Captured income & expense entries</CardTitle>
              <CardDescription>Maintenance job costs and rent invoices flow in automatically — capture everything else here.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead><TableHead>Building</TableHead><TableHead>Type</TableHead>
                    <TableHead>Category</TableHead><TableHead>Description</TableHead>
                    <TableHead className="text-right">Amount</TableHead><TableHead>Invoice</TableHead><TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(entriesQ.data ?? []).map((e) => (
                    <TableRow key={e.id}>
                      <TableCell>{e.entry_date}</TableCell>
                      <TableCell>{e.accommodations?.name ?? "—"}</TableCell>
                      <TableCell>
                        <Badge variant={e.direction === "income" ? "default" : "secondary"} className="capitalize">{e.direction}</Badge>
                      </TableCell>
                      <TableCell>{categoryLabel(e.category)}</TableCell>
                      <TableCell className="max-w-64 truncate text-muted-foreground">{e.description ?? "—"}</TableCell>
                      <TableCell className="text-right">{money(e.amount)}</TableCell>
                      <TableCell>
                        {e.invoice_path ? (
                          <Button variant="link" size="sm" className="h-auto p-0" onClick={() => void openInvoice(e.invoice_path!)}>
                            <Paperclip className="mr-1 h-3.5 w-3.5" /> View
                          </Button>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" onClick={() => del.mutate(e.id)} aria-label="Delete entry">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {!entriesQ.data?.length && (
                    <TableRow><TableCell colSpan={8} className="text-muted-foreground">No entries captured yet.</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <NoiDrilldownDialog scope={drill} accommodationId={scopeId} onOpenChange={(o) => !o && setDrill(null)} />
    </div>

  );
}

function Kpi({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">{icon}{label}</CardTitle>
      </CardHeader>
      <CardContent><p className="text-2xl font-semibold">{value}</p></CardContent>
    </Card>
  );
}

function EntryDialog({
  accommodations, defaultAccommodation, incomeCategories, expenseCategories,
}: {
  accommodations: Array<{ id: string; name: string }>;
  defaultAccommodation: string;
  incomeCategories: string[];
  expenseCategories: string[];
}) {
  const [open, setOpen] = useState(false);
  const target = defaultAccommodation || accommodations[0]?.id || "";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button><Plus className="mr-2 h-4 w-4" /> Capture entry</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Capture income or expense</DialogTitle>
          <DialogDescription>Pick a category or create a new item under Other, and take a photo of the invoice.</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="expense">
          <TabsList>
            <TabsTrigger value="expense">Expense</TabsTrigger>
            <TabsTrigger value="income">Income</TabsTrigger>
          </TabsList>
          <TabsContent value="expense" className="mt-4">
            <EntryForm
              key={`e-${target}`}
              direction="expense"
              categories={expenseCategories}
              accommodations={accommodations}
              defaultAccommodation={target}
              onCaptured={() => setOpen(false)}
            />
          </TabsContent>
          <TabsContent value="income" className="mt-4">
            <EntryForm
              key={`i-${target}`}
              direction="income"
              categories={incomeCategories}
              accommodations={accommodations}
              defaultAccommodation={target}
              onCaptured={() => setOpen(false)}
            />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
