import { useMemo, useState } from "react";
import { Brain, Download, FileText, Loader2, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { downloadCSV, downloadPDF, type ExportCol } from "@/lib/table-export";
import { saveBlob } from "@/lib/download";
import { computeNoiExplain, type NoiExplain } from "@/lib/noi-explain";
import type { NoiResult } from "@/lib/building-noi.functions";

const money = (v: number | null | undefined) =>
  `R ${Number(v ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const pct1 = (v: number | null | undefined) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`);
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${money(Math.abs(v))}`;
const signedPct = (v: number | null) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`);

function Delta({ value, goodWhenUp = true }: { value: number; goodWhenUp?: boolean }) {
  if (!value) return <span className="text-muted-foreground">no change</span>;
  const good = goodWhenUp ? value > 0 : value < 0;
  const Icon = value > 0 ? TrendingUp : TrendingDown;
  return (
    <span className={good ? "inline-flex items-center gap-1 text-success-ink" : "inline-flex items-center gap-1 text-destructive"}>
      <Icon className="h-3.5 w-3.5" />
      {signed(value)}
    </span>
  );
}

function summaryText(d: NoiResult, x: NoiExplain, analysis?: string) {
  const lines: string[] = [];
  lines.push(`Grow-Link — Decision brief`);
  lines.push(`Building: ${d.building.name}`);
  lines.push(`Generated: ${new Date().toLocaleString("en-ZA")}`);
  lines.push(`Current period: ${x.currentLabel}    Comparison period: ${x.previousLabel}`);
  lines.push("");
  lines.push("KEY FACTORS");
  x.headlines.forEach((h) => lines.push(`- ${h}`));
  lines.push("");
  lines.push("WHAT CHANGED SINCE THE LAST PERIOD");
  x.changes.forEach((c) =>
    lines.push(
      `- ${c.metric}: ${c.format === "money" ? money(c.current) : `${c.current.toFixed(1)}%`} vs ${
        c.format === "money" ? money(c.previous) : `${c.previous.toFixed(1)}%`
      } (${c.format === "money" ? signed(c.delta) : `${c.delta > 0 ? "+" : ""}${c.delta.toFixed(1)}pp`})`,
    ),
  );
  lines.push("");
  lines.push("TOP COST DRIVERS");
  x.drivers.forEach((r) =>
    lines.push(
      `- ${r.category}: ${money(r.current)} (${pct1(r.shareOfExpense)} of opex), change ${signed(r.delta)}${
        r.contributionToChange != null ? `, ${Math.round(r.contributionToChange * 100)}% of total expense movement` : ""
      }`,
    ),
  );
  lines.push("");
  lines.push("REVENUE SENSITIVITY (per month, variable cost share " + Math.round(x.variableCostShare * 100) + "%)");
  x.sensitivity.forEach((s) =>
    lines.push(`- ${s.label}: income ${money(s.income)}, opex ${money(s.expense)}, NOI ${money(s.noi)} (${signed(s.noiDelta)}), ratio ${pct1(s.opexRatio)}`),
  );
  if (x.breakevenIncomeDropPct != null)
    lines.push(`- Breakeven: revenue can fall ${x.breakevenIncomeDropPct.toFixed(1)}% before NOI reaches zero.`);
  if (analysis) {
    lines.push("");
    lines.push("WRITTEN NARRATIVE");
    lines.push(analysis);
  }
  return lines.join("\n");
}

export function NoiDecisionBriefCard({
  data,
  analysis,
  isPending,
  onRun,
}: {
  data: NoiResult | undefined;
  analysis?: string;
  isPending: boolean;
  onRun: () => void;
}) {
  const [tab, setTab] = useState("factors");
  const x = useMemo(() => (data ? computeNoiExplain(data) : null), [data]);
  const [exporting, setExporting] = useState(false);

  const downloadTxt = () => {
    if (!data || !x) return;
    saveBlob(new Blob([summaryText(data, x, analysis)], { type: "text/plain;charset=utf-8;" }), `noi-decision-brief-${data.building.name.replace(/\W+/g, "-").toLowerCase()}.txt`);
  };

  const downloadCsv = () => {
    if (!x) return;
    type Row = { section: string; item: string; current: string; previous: string; change: string; note: string };
    const rows: Row[] = [
      ...x.changes.map((c) => ({
        section: "What changed",
        item: c.metric,
        current: c.format === "money" ? money(c.current) : `${c.current.toFixed(1)}%`,
        previous: c.format === "money" ? money(c.previous) : `${c.previous.toFixed(1)}%`,
        change: c.format === "money" ? signed(c.delta) : `${c.delta > 0 ? "+" : ""}${c.delta.toFixed(1)}pp`,
        note: signedPct(c.deltaPct),
      })),
      ...x.drivers.map((r) => ({
        section: "Cost driver",
        item: r.category,
        current: money(r.current),
        previous: money(r.previous),
        change: signed(r.delta),
        note: `${pct1(r.shareOfExpense)} of opex${r.contributionToChange != null ? ` · ${Math.round(r.contributionToChange * 100)}% of change` : ""}`,
      })),
      ...x.sensitivity.map((s) => ({
        section: "Revenue sensitivity",
        item: s.label,
        current: money(s.noi),
        previous: money(s.income),
        change: signed(s.noiDelta),
        note: `opex ratio ${pct1(s.opexRatio)}`,
      })),
    ];
    const cols: ExportCol<Row>[] = [
      { header: "Section", value: (r) => r.section },
      { header: "Item", value: (r) => r.item },
      { header: "Current", value: (r) => r.current },
      { header: "Previous / income", value: (r) => r.previous },
      { header: "Change", value: (r) => r.change },
      { header: "Note", value: (r) => r.note },
    ];
    downloadCSV("noi-decision-brief", rows, cols);
  };

  const downloadPdf = async () => {
    if (!data || !x) return;
    setExporting(true);
    try {
      type Row = { section: string; item: string; current: string; previous: string; change: string; note: string };
      const rows: Row[] = [
        ...x.changes.map((c) => ({
          section: "What changed",
          item: c.metric,
          current: c.format === "money" ? money(c.current) : `${c.current.toFixed(1)}%`,
          previous: c.format === "money" ? money(c.previous) : `${c.previous.toFixed(1)}%`,
          change: c.format === "money" ? signed(c.delta) : `${c.delta > 0 ? "+" : ""}${c.delta.toFixed(1)}pp`,
          note: signedPct(c.deltaPct),
        })),
        ...x.drivers.map((r) => ({
          section: "Cost driver",
          item: r.category,
          current: money(r.current),
          previous: money(r.previous),
          change: signed(r.delta),
          note: `${pct1(r.shareOfExpense)} of opex`,
        })),
        ...x.sensitivity.map((s) => ({
          section: "Revenue sensitivity",
          item: s.label,
          current: money(s.noi),
          previous: money(s.income),
          change: signed(s.noiDelta),
          note: `ratio ${pct1(s.opexRatio)}`,
        })),
      ];
      await downloadPDF(
        "noi-decision-brief",
        `Decision brief — ${data.building.name}`,
        rows,
        [
          { header: "Section", value: (r) => r.section },
          { header: "Item", value: (r) => r.item },
          { header: "Current", value: (r) => r.current },
          { header: "Previous", value: (r) => r.previous },
          { header: "Change", value: (r) => r.change },
          { header: "Note", value: (r) => r.note },
        ],
        {
          subtitle: `Current period ${x.currentLabel} vs prior ${x.previousLabel}`,
          kpis: [
            { label: "NOI", value: money(x.current.noi), hint: `${signed(x.current.noi - x.previous.noi)} vs prior` },
            { label: "Income", value: money(x.current.income), hint: `${signed(x.current.income - x.previous.income)} vs prior` },
            { label: "Opex ratio", value: pct1(x.current.opexRatio), hint: `prior ${pct1(x.previous.opexRatio)}` },
            {
              label: "Breakeven headroom",
              value: x.breakevenIncomeDropPct != null ? `${x.breakevenIncomeDropPct.toFixed(1)}%` : "—",
              hint: "revenue drop to zero NOI",
            },
          ],
          notes: {
            title: "Explainable factors",
            body: [...x.headlines, ...(analysis ? ["", analysis] : [])].join("\n"),
          },
        },
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Decision brief</CardTitle>
          <CardDescription>
            Explainable factors behind the numbers — top cost drivers, revenue sensitivity and what changed since the last period.
            {x ? ` Comparing ${x.currentLabel} against ${x.previousLabel}.` : ""}
          </CardDescription>
        </div>
        <div className="flex gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" disabled={!x || exporting}>
                {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                Download summary
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={downloadPdf}><FileText className="mr-2 h-4 w-4" />PDF report</DropdownMenuItem>
              <DropdownMenuItem onClick={downloadCsv}><Download className="mr-2 h-4 w-4" />CSV factors</DropdownMenuItem>
              <DropdownMenuItem onClick={downloadTxt}><FileText className="mr-2 h-4 w-4" />Text summary</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button onClick={onRun} disabled={isPending || !data}>
            {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Brain className="mr-2 h-4 w-4" />}
            Run analysis
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!x ? (
          <p className="text-sm text-muted-foreground">Load a building to see the explainable factors.</p>
        ) : (
          <>
            <ul className="grid gap-2 md:grid-cols-2">
              {x.headlines.map((h) => (
                <li key={h} className="rounded-md border bg-muted/40 p-3 text-sm">{h}</li>
              ))}
            </ul>

            <Tabs value={tab} onValueChange={setTab}>
              <TabsList>
                <TabsTrigger value="factors">Cost drivers</TabsTrigger>
                <TabsTrigger value="sensitivity">Revenue sensitivity</TabsTrigger>
                <TabsTrigger value="changes">What changed</TabsTrigger>
                <TabsTrigger value="narrative">Written narrative</TabsTrigger>
              </TabsList>

              <TabsContent value="factors" className="mt-3">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Category</TableHead>
                      <TableHead className="text-right">This period</TableHead>
                      <TableHead className="text-right">Prior period</TableHead>
                      <TableHead className="text-right">Change</TableHead>
                      <TableHead className="text-right">Share of opex</TableHead>
                      <TableHead className="text-right">Of total movement</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {x.drivers.map((r) => (
                      <TableRow key={r.category}>
                        <TableCell className="font-medium capitalize">{r.category}</TableCell>
                        <TableCell className="text-right">{money(r.current)}</TableCell>
                        <TableCell className="text-right">{money(r.previous)}</TableCell>
                        <TableCell className="text-right"><Delta value={r.delta} goodWhenUp={false} /></TableCell>
                        <TableCell className="text-right">{pct1(r.shareOfExpense)}</TableCell>
                        <TableCell className="text-right">
                          {r.contributionToChange == null ? "—" : `${Math.round(r.contributionToChange * 100)}%`}
                        </TableCell>
                      </TableRow>
                    ))}
                    {!x.drivers.length && (
                      <TableRow><TableCell colSpan={6} className="text-muted-foreground">No categorised expenses in this window.</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </TabsContent>

              <TabsContent value="sensitivity" className="mt-3 space-y-3">
                <p className="text-sm text-muted-foreground">
                  Monthly averages flexed by revenue movement, assuming {Math.round(x.variableCostShare * 100)}% of operating cost varies with occupancy.
                  {x.breakevenIncomeDropPct != null && (
                    <> Breakeven headroom: <Badge variant="secondary">{x.breakevenIncomeDropPct.toFixed(1)}% revenue drop</Badge></>
                  )}
                </p>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Scenario</TableHead>
                      <TableHead className="text-right">Income / month</TableHead>
                      <TableHead className="text-right">Opex / month</TableHead>
                      <TableHead className="text-right">NOI / month</TableHead>
                      <TableHead className="text-right">vs today</TableHead>
                      <TableHead className="text-right">Opex ratio</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {x.sensitivity.map((s) => (
                      <TableRow key={s.label} className={s.incomeChangePct === 0 ? "bg-muted/40 font-medium" : undefined}>
                        <TableCell>{s.incomeChangePct === 0 ? "Today" : s.label}</TableCell>
                        <TableCell className="text-right">{money(s.income)}</TableCell>
                        <TableCell className="text-right">{money(s.expense)}</TableCell>
                        <TableCell className="text-right">{money(s.noi)}</TableCell>
                        <TableCell className="text-right"><Delta value={s.noiDelta} /></TableCell>
                        <TableCell className="text-right">{pct1(s.opexRatio)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TabsContent>

              <TabsContent value="changes" className="mt-3">
                {!x.hasPrevious && (
                  <p className="mb-2 text-sm text-muted-foreground">Not enough history yet for a full prior-period comparison.</p>
                )}
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Metric</TableHead>
                      <TableHead className="text-right">{x.currentLabel}</TableHead>
                      <TableHead className="text-right">{x.previousLabel}</TableHead>
                      <TableHead className="text-right">Change</TableHead>
                      <TableHead className="text-right">%</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {x.changes.map((c) => (
                      <TableRow key={c.metric}>
                        <TableCell className="font-medium">{c.metric}</TableCell>
                        <TableCell className="text-right">{c.format === "money" ? money(c.current) : `${c.current.toFixed(1)}%`}</TableCell>
                        <TableCell className="text-right">{c.format === "money" ? money(c.previous) : `${c.previous.toFixed(1)}%`}</TableCell>
                        <TableCell className="text-right">
                          {c.format === "money"
                            ? <Delta value={c.delta} goodWhenUp={c.metric !== "Operating expenses"} />
                            : `${c.delta > 0 ? "+" : ""}${c.delta.toFixed(1)}pp`}
                        </TableCell>
                        <TableCell className="text-right">{signedPct(c.deltaPct)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TabsContent>

              <TabsContent value="narrative" className="mt-3">
                {analysis ? (
                  <p className="whitespace-pre-wrap text-sm leading-relaxed">{analysis}</p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Run the analysis for a written read on cost ratios, seasonal spikes, sensitivity and budget actions.
                  </p>
                )}
              </TabsContent>
            </Tabs>
          </>
        )}
      </CardContent>
    </Card>
  );
}
