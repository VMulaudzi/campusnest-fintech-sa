import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { downloadCSV } from "@/lib/table-export";
import type { NoiResult } from "@/lib/building-noi.functions";

const money = (v: number | null | undefined) =>
  `R ${Number(v ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const pct = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v * 1000) / 10}%`);
const r2 = (n: number) => Math.round(n * 100) / 100;

const DEFAULTS = { occupancy: 0, rentGrowth: 0, costGrowth: 0, variableShare: 40 };

export function NoiScenarioCard({ data }: { data: NoiResult | undefined }) {
  const [occupancy, setOccupancy] = useState(DEFAULTS.occupancy);
  const [rentGrowth, setRentGrowth] = useState(DEFAULTS.rentGrowth);
  const [costGrowth, setCostGrowth] = useState(DEFAULTS.costGrowth);
  const [variableShare, setVariableShare] = useState(DEFAULTS.variableShare);

  const rows = useMemo(() => {
    const base = data?.forecast ?? [];
    return base.map((f, i) => {
      const h = i + 1;
      const occ = 1 + occupancy / 100;
      const rent = Math.pow(1 + rentGrowth / 100, h / 12);
      const cost = Math.pow(1 + costGrowth / 100, h / 12);
      const varPart = variableShare / 100;
      const income = r2(f.income * occ * rent);
      // fixed opex is unaffected by occupancy; the variable share scales with it
      const expense = r2(f.expense * cost * (1 - varPart + varPart * occ));
      return {
        month: f.month,
        baseIncome: f.income,
        baseExpense: f.expense,
        baseNoi: f.noi,
        baseRatio: f.income > 0 ? Math.round((f.expense / f.income) * 1000) / 10 : null,
        income,
        expense,
        noi: r2(income - expense),
        ratio: income > 0 ? Math.round((expense / income) * 1000) / 10 : null,
      };
    });
  }, [data, occupancy, rentGrowth, costGrowth, variableShare]);

  const totals = useMemo(() => {
    const sum = (k: "income" | "expense" | "noi" | "baseIncome" | "baseExpense" | "baseNoi") =>
      r2(rows.reduce((s, r) => s + (r[k] as number), 0));
    const income = sum("income");
    const expense = sum("expense");
    const baseIncome = sum("baseIncome");
    const baseExpense = sum("baseExpense");
    return {
      income,
      expense,
      noi: r2(income - expense),
      ratio: income > 0 ? expense / income : null,
      baseIncome,
      baseExpense,
      baseNoi: r2(baseIncome - baseExpense),
      baseRatio: baseIncome > 0 ? baseExpense / baseIncome : null,
    };
  }, [rows]);

  const dirty = occupancy !== DEFAULTS.occupancy || rentGrowth !== DEFAULTS.rentGrowth || costGrowth !== DEFAULTS.costGrowth || variableShare !== DEFAULTS.variableShare;
  const noiDelta = r2(totals.noi - totals.baseNoi);

  if (!rows.length) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Scenario planning</CardTitle>
          <CardDescription>
            Capture at least three months of income and expenses so a baseline 12-month projection can be modelled.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Scenario drivers</CardTitle>
            <CardDescription>Flex occupancy, rent growth and maintenance cost growth against the baseline 12-month projection.</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setOccupancy(DEFAULTS.occupancy);
                setRentGrowth(DEFAULTS.rentGrowth);
                setCostGrowth(DEFAULTS.costGrowth);
                setVariableShare(DEFAULTS.variableShare);
              }}
              disabled={!dirty}
            >
              <RotateCcw className="mr-2 h-4 w-4" /> Reset
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                downloadCSV("noi-scenario", rows, [
                  { header: "Month", value: (r) => r.month },
                  { header: "Baseline income", value: (r) => r.baseIncome },
                  { header: "Scenario income", value: (r) => r.income },
                  { header: "Baseline expense", value: (r) => r.baseExpense },
                  { header: "Scenario expense", value: (r) => r.expense },
                  { header: "Baseline NOI", value: (r) => r.baseNoi },
                  { header: "Scenario NOI", value: (r) => r.noi },
                  { header: "Baseline opex ratio %", value: (r) => r.baseRatio ?? "" },
                  { header: "Scenario opex ratio %", value: (r) => r.ratio ?? "" },
                ])
              }
            >
              <Download className="mr-2 h-4 w-4" /> Export scenario
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid gap-6 sm:grid-cols-2">
          <Driver
            label="Occupancy change"
            hint="Shifts projected rental income, and the variable part of operating costs."
            value={occupancy}
            onChange={setOccupancy}
            min={-30}
            max={20}
            step={1}
            format={(v) => `${v > 0 ? "+" : ""}${v}%`}
          />
          <Driver
            label="Rent growth (annual)"
            hint="Escalation applied to projected rental income over the 12 months."
            value={rentGrowth}
            onChange={setRentGrowth}
            min={-10}
            max={20}
            step={0.5}
            format={(v) => `${v > 0 ? "+" : ""}${v}%`}
          />
          <Driver
            label="Maintenance & cost growth (annual)"
            hint="Escalation applied to maintenance job costs and other operating expenses."
            value={costGrowth}
            onChange={setCostGrowth}
            min={-10}
            max={30}
            step={0.5}
            format={(v) => `${v > 0 ? "+" : ""}${v}%`}
          />
          <Driver
            label="Variable share of operating costs"
            hint="How much of opex moves with occupancy (utilities, cleaning, wear and tear). The rest is fixed."
            value={variableShare}
            onChange={setVariableShare}
            min={0}
            max={100}
            step={5}
            format={(v) => `${v}%`}
          />
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Scenario income (12m)" value={money(totals.income)} sub={`Baseline ${money(totals.baseIncome)}`} />
        <Stat label="Scenario expenses (12m)" value={money(totals.expense)} sub={`Baseline ${money(totals.baseExpense)}`} />
        <Stat
          label="Scenario NOI (12m)"
          value={money(totals.noi)}
          sub={`${noiDelta >= 0 ? "+" : ""}${money(noiDelta)} vs baseline`}
          tone={noiDelta >= 0 ? "up" : "down"}
        />
        <Stat label="Scenario opex ratio" value={pct(totals.ratio)} sub={`Baseline ${pct(totals.baseRatio)}`} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Projected NOI — baseline vs scenario</CardTitle>
          <CardDescription>Monthly net operating income under the current driver settings.</CardDescription>
        </CardHeader>
        <CardContent className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={rows}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis dataKey="month" fontSize={11} />
              <YAxis fontSize={11} />
              <Tooltip formatter={(v: number) => money(v)} />
              <Legend />
              <Area type="monotone" dataKey="baseNoi" name="Baseline NOI" stroke="var(--muted-foreground)" fill="color-mix(in oklab, var(--muted-foreground) 12%, transparent)" />
              <Area type="monotone" dataKey="noi" name="Scenario NOI" stroke="var(--primary)" fill="color-mix(in oklab, var(--primary) 18%, transparent)" />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Projected operating expense ratio</CardTitle>
          <CardDescription>Above 100% the building is projected to spend more than it earns that month.</CardDescription>
        </CardHeader>
        <CardContent className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis dataKey="month" fontSize={11} />
              <YAxis fontSize={11} unit="%" />
              <Tooltip formatter={(v: number) => `${v}%`} />
              <Legend />
              <Line type="monotone" dataKey="baseRatio" name="Baseline ratio" stroke="var(--muted-foreground)" strokeDasharray="4 4" dot={false} />
              <Line type="monotone" dataKey="ratio" name="Scenario ratio" stroke="var(--destructive)" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Month by month</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead className="text-right">Income</TableHead>
                <TableHead className="text-right">Expenses</TableHead>
                <TableHead className="text-right">NOI</TableHead>
                <TableHead className="text-right">Δ vs baseline</TableHead>
                <TableHead className="text-right">Opex ratio</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const delta = r2(r.noi - r.baseNoi);
                return (
                  <TableRow key={r.month}>
                    <TableCell className="font-medium">{r.month}</TableCell>
                    <TableCell className="text-right">{money(r.income)}</TableCell>
                    <TableCell className="text-right">{money(r.expense)}</TableCell>
                    <TableCell className="text-right">{money(r.noi)}</TableCell>
                    <TableCell className={`text-right ${delta >= 0 ? "text-success-ink" : "text-destructive"}`}>
                      {delta >= 0 ? "+" : ""}{money(delta)}
                    </TableCell>
                    <TableCell className="text-right">{r.ratio == null ? "—" : `${r.ratio}%`}</TableCell>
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

function Driver({
  label, hint, value, onChange, min, max, step, format,
}: {
  label: string; hint: string; value: number; onChange: (v: number) => void;
  min: number; max: number; step: number; format: (v: number) => string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-sm">{label}</Label>
        <Badge variant="secondary">{format(value)}</Badge>
      </div>
      <Slider value={[value]} min={min} max={max} step={step} onValueChange={(v) => onChange(v[0] ?? 0)} aria-label={label} />
      <p className="text-xs text-muted-foreground">{hint}</p>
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
