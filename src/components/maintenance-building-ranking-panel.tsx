import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { getBuildingRanking } from "@/lib/maintenance-building-ranking.functions";
import type { BuildingStat } from "@/lib/maintenance-insights.functions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Download, Loader2, RotateCcw, SlidersHorizontal } from "lucide-react";
import { downloadCSV } from "@/lib/table-export";

const CATEGORY_LABELS: Record<string, string> = {
  electrical: "Electrical",
  plumbing: "Plumbing",
  hot_water: "Hot water",
  cleaning: "Cleaning",
  waste: "Waste & bins",
  doors_windows: "Doors & windows",
  appliances: "Appliances",
  carpentry: "Carpentry",
  security: "Security",
  other: "Other",
};
const CATEGORIES = Object.keys(CATEGORY_LABELS);
const PRIORITIES: Array<{ value: string; label: string }> = [
  { value: "urgent", label: "Urgent" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

const catLabel = (c: string | null) => (c ? (CATEGORY_LABELS[c] ?? c) : "—");
const money = (n: number) => `R${n.toLocaleString("en-ZA", { maximumFractionDigits: 0 })}`;

function riskBadge(score: number) {
  if (score >= 60) return { label: "High demand", variant: "destructive" as const };
  if (score >= 30) return { label: "Watch", variant: "secondary" as const };
  return { label: "Stable", variant: "outline" as const };
}

function isoDaysAgo(months: number) {
  return new Date(Date.now() - months * 30 * 86_400_000).toISOString().slice(0, 10);
}

export function BuildingRankingPanel({
  fallback,
  months,
  accommodationId,
  onDrill,
}: {
  fallback: BuildingStat[];
  months: number;
  accommodationId: string;
  onDrill: (id: string) => void;
}) {
  const run = useServerFn(getBuildingRanking);
  const defaultFrom = isoDaysAgo(months);
  const today = new Date().toISOString().slice(0, 10);

  const [campusId, setCampusId] = useState("all");
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(today);
  const [categories, setCategories] = useState<string[]>([]);
  const [priorities, setPriorities] = useState<string[]>([]);
  const [applied, setApplied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<BuildingStat[] | null>(null);

  useEffect(() => {
    setFrom(isoDaysAgo(months));
  }, [months]);

  const campuses = useQuery({
    queryKey: ["maintenance-ranking-campuses"],
    queryFn: async () =>
      (await supabase.from("campuses").select("id, name, universities(name)").order("name")).data ??
      [],
  });

  const toggle = (list: string[], set: (v: string[]) => void, value: string) =>
    set(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  const apply = async () => {
    setBusy(true);
    try {
      const res = await run({
        data: { accommodationId, campusId, from, to, categories, priorities },
      });
      setRows(res.buildings);
      setApplied(true);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setCampusId("all");
    setFrom(isoDaysAgo(months));
    setTo(today);
    setCategories([]);
    setPriorities([]);
    setRows(null);
    setApplied(false);
  };

  const display = applied && rows ? rows : fallback;

  const summary = useMemo(() => {
    const bits: string[] = [];
    if (campusId !== "all") {
      const c = (campuses.data ?? []).find((x) => x.id === campusId);
      bits.push(`Campus: ${c?.name ?? "selected"}`);
    }
    bits.push(`${from} → ${to}`);
    if (categories.length) bits.push(`Items: ${categories.map((c) => catLabel(c)).join(", ")}`);
    if (priorities.length)
      bits.push(
        `Urgency: ${priorities.map((p) => PRIORITIES.find((x) => x.value === p)?.label ?? p).join(", ")}`,
      );
    return bits.join(" · ");
  }, [campusId, campuses.data, from, to, categories, priorities]);

  const exportCsv = () => {
    downloadCSV(
      `growlink-maintenance-by-building-${new Date().toISOString().slice(0, 10)}`,
      display,
      [
        { header: "Building", value: (b) => b.building },
        { header: "Total issues", value: (b) => b.total },
        { header: "Open", value: (b) => b.open },
        { header: "Closed", value: (b) => b.closed },
        { header: "Urgent", value: (b) => b.urgent },
        { header: "Avg days to close", value: (b) => b.avgDaysToClose ?? "" },
        { header: "Top issue", value: (b) => catLabel(b.topCategory) },
        { header: "Top issue count", value: (b) => b.topCategoryCount },
        { header: "Spend (R)", value: (b) => b.cost },
        { header: "Demand score", value: (b) => b.riskScore },
        { header: "Filters", value: () => (applied ? summary : "None") },
      ],
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border p-3">
        <div className="mb-3 flex items-center gap-2 text-sm font-medium">
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          Advanced filters
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <Label htmlFor="br-campus" className="mb-1 block text-xs text-muted-foreground">
              Campus
            </Label>
            <Select value={campusId} onValueChange={setCampusId}>
              <SelectTrigger id="br-campus">
                <SelectValue placeholder="All campuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All campuses</SelectItem>
                {(campuses.data ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                    {c.universities?.name ? ` — ${c.universities.name}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="br-from" className="mb-1 block text-xs text-muted-foreground">
              Reported from
            </Label>
            <Input
              id="br-from"
              type="date"
              value={from}
              max={to}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="br-to" className="mb-1 block text-xs text-muted-foreground">
              Reported to
            </Label>
            <Input
              id="br-to"
              type="date"
              value={to}
              min={from}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
        </div>

        <fieldset className="mt-4">
          <legend className="mb-2 text-xs text-muted-foreground">Issue category</legend>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((c) => {
              const on = categories.includes(c);
              return (
                <Button
                  key={c}
                  type="button"
                  size="sm"
                  variant={on ? "default" : "outline"}
                  aria-pressed={on}
                  onClick={() => toggle(categories, setCategories, c)}
                >
                  {CATEGORY_LABELS[c]}
                </Button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="mt-4">
          <legend className="mb-2 text-xs text-muted-foreground">Urgency level</legend>
          <div className="flex flex-wrap gap-2">
            {PRIORITIES.map((p) => {
              const on = priorities.includes(p.value);
              return (
                <Button
                  key={p.value}
                  type="button"
                  size="sm"
                  variant={on ? "default" : "outline"}
                  aria-pressed={on}
                  onClick={() => toggle(priorities, setPriorities, p.value)}
                >
                  {p.label}
                </Button>
              );
            })}
          </div>
        </fieldset>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button onClick={() => void apply()} disabled={busy}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {busy ? "Filtering…" : "Apply filters"}
          </Button>
          <Button variant="ghost" onClick={reset} disabled={busy}>
            <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
            Reset
          </Button>
          <Button variant="outline" onClick={exportCsv}>
            <Download className="mr-2 h-4 w-4" aria-hidden="true" />
            Export ranking CSV
          </Button>
          {applied && <span className="text-xs text-muted-foreground">Filtered: {summary}</span>}
        </div>
      </div>

      {display.length === 0 ? (
        <p className="text-sm text-muted-foreground">No requests match these filters.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <caption className="sr-only">Buildings ranked by maintenance issues</caption>
            <thead>
              <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                <th scope="col" className="py-2 pr-3">
                  #
                </th>
                <th scope="col" className="py-2 pr-3">
                  Building
                </th>
                <th scope="col" className="py-2 pr-3">
                  Total issues
                </th>
                <th scope="col" className="py-2 pr-3">
                  Open
                </th>
                <th scope="col" className="py-2 pr-3">
                  Closed
                </th>
                <th scope="col" className="py-2 pr-3">
                  Urgent
                </th>
                <th scope="col" className="py-2 pr-3">
                  Avg days to close
                </th>
                <th scope="col" className="py-2 pr-3">
                  Top issue
                </th>
                <th scope="col" className="py-2 pr-3">
                  Spend
                </th>
                <th scope="col" className="py-2">
                  Demand
                </th>
              </tr>
            </thead>
            <tbody>
              {display.map((b, i) => {
                const badge = riskBadge(b.riskScore);
                return (
                  <tr
                    key={b.id}
                    className="cursor-pointer border-b last:border-0 hover:bg-muted/50"
                    onClick={() => onDrill(b.id)}
                  >
                    <td className="py-2 pr-3 text-muted-foreground">{i + 1}</td>
                    <td className="py-2 pr-3 font-medium">
                      <button
                        type="button"
                        className="text-left underline-offset-4 hover:underline focus-visible:underline"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDrill(b.id);
                        }}
                        aria-label={`View maintenance breakdown for ${b.building}`}
                      >
                        {b.building}
                      </button>
                    </td>
                    <td className="py-2 pr-3">{b.total}</td>
                    <td className="py-2 pr-3 font-medium">{b.open}</td>
                    <td className="py-2 pr-3">{b.closed}</td>
                    <td className="py-2 pr-3">{b.urgent}</td>
                    <td className="py-2 pr-3">{b.avgDaysToClose ?? "—"}</td>
                    <td className="py-2 pr-3">
                      {catLabel(b.topCategory)}
                      {b.topCategoryCount ? ` (${b.topCategoryCount})` : ""}
                    </td>
                    <td className="py-2 pr-3">{money(b.cost)}</td>
                    <td className="py-2">
                      <Badge variant={badge.variant}>
                        {badge.label} · {b.riskScore}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Select a building to see the rooms, common areas, items and services behind its score.
      </p>
    </div>
  );
}
