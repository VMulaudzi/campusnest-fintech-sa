import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from "recharts";
import { useState } from "react";
import { BedDouble, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadOccupancyReportPdf } from "@/lib/occupancy-report";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { OwnershipBadge } from "@/components/ownership-badge";
import { OWNERSHIP_LABEL, OWNERSHIPS, occupancyByOwnership, type Ownership, type OwnershipOccupancy } from "@/lib/accommodation-ownership";

/** Occupied beds take the ownership colour (matching the badge); empty beds are a quiet track. */
const OCCUPIED_COLOR: Record<Ownership, string> = { private: "var(--chart-2)", university: "var(--primary)" };

const label = (s: string) => {
  const t = s.replace(/^\[Demo\]\s*/, "").trim();
  return t.length > 20 ? `${t.slice(0, 19)}…` : t;
};

type Row = { id: string; name: string; ownership?: string | null; beds: number; occupied: number };

/** Beds occupied vs empty for every residence, private and university-owned side by side, with vacancy rates. */
export function OccupancyComparisonChart({ rows, onOpenResidence, universityName, scopeLabel }: {
  rows: Row[];
  onOpenResidence?: (r: { id: string; name: string }) => void;
  universityName?: string | null;
  /** Which residences are shown (All / Private / University-owned), printed on the PDF. */
  scopeLabel?: string;
}) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      await downloadOccupancyReportPdf(rows, { universityName, scopeLabel });
    } catch (e) {
      toast.error(`Could not create the PDF: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  const groups = occupancyByOwnership(rows);
  const shown = OWNERSHIPS.map((o) => groups[o]).filter((g) => g.residences.length > 0);
  if (shown.length === 0) return null;
  const maxBeds = Math.max(1, ...shown.flatMap((g) => g.residences.map((r) => r.beds)));

  return (
    <Card className="min-w-0 shadow-soft">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base"><BedDouble className="h-4 w-4 text-primary" />Occupancy by residence</CardTitle>
          <Button size="sm" variant="outline" className="print:hidden" onClick={download} disabled={busy}>
            {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}Download PDF report
          </Button>
        </div>
        <CardDescription>Beds filled and empty in every residence, with the vacancy rate. Emptiest residences first; bars share one scale so sizes compare directly.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className={`grid gap-3 ${shown.length > 1 ? "sm:grid-cols-2" : ""}`}>
          {shown.map((g) => <GroupSummary key={g.ownership} g={g} />)}
        </div>
        {shown.map((g) => <GroupChart key={g.ownership} g={g} maxBeds={maxBeds} onOpenResidence={onOpenResidence} />)}
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          {shown.map((g) => (
            <span key={g.ownership} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: OCCUPIED_COLOR[g.ownership] }} />Occupied — {OWNERSHIP_LABEL[g.ownership].toLowerCase()}</span>
          ))}
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-border bg-muted" />Empty beds</span>
        </div>
      </CardContent>
    </Card>
  );
}

function GroupSummary({ g }: { g: OwnershipOccupancy }) {
  const occPct = g.beds ? Math.round((Math.min(g.occupied, g.beds) / g.beds) * 100) : 0;
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <OwnershipBadge ownership={g.ownership} />
        <span className="text-xs text-muted-foreground">{g.residences.length} {g.residences.length === 1 ? "residence" : "residences"}</span>
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <p className="font-serif text-3xl leading-none tabular-nums">{g.vacancyPct == null ? "—" : `${g.vacancyPct}%`}</p>
          <p className="mt-1 text-xs text-muted-foreground">vacancy rate</p>
        </div>
        <p className="text-right text-sm tabular-nums"><span className="font-semibold">{g.occupied}</span> of {g.beds} beds filled<br /><span className="text-xs text-muted-foreground">{g.vacant} empty</span></p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${occPct}% of beds occupied`}>
        <div className="h-full rounded-full" style={{ width: `${occPct}%`, background: OCCUPIED_COLOR[g.ownership] }} />
      </div>
    </div>
  );
}

function GroupChart({ g, maxBeds, onOpenResidence }: { g: OwnershipOccupancy; maxBeds: number; onOpenResidence?: (r: { id: string; name: string }) => void }) {
  const config = {
    occupied: { label: "Occupied beds", color: OCCUPIED_COLOR[g.ownership] },
    vacant: { label: "Empty beds", color: "var(--muted)" },
  } satisfies ChartConfig;
  const data = g.residences.map((r) => ({
    ...r,
    short: label(r.name),
    tag: r.beds ? `${r.occupied}/${r.beds} · ${r.vacancyPct}% vacant` : "No beds recorded",
  }));
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">{OWNERSHIP_LABEL[g.ownership]}</p>
      <ChartContainer config={config} className="w-full aspect-auto" style={{ height: data.length * 44 + 16 }}>
        <BarChart data={data} layout="vertical" margin={{ left: 4, right: 132, top: 4, bottom: 4 }} barCategoryGap={10}>
          <CartesianGrid horizontal={false} />
          <XAxis type="number" domain={[0, maxBeds]} hide />
          <YAxis type="category" dataKey="short" width={160} tickLine={false} axisLine={false} interval={0} tick={OneLineTick} />
          <ChartTooltip cursor={{ fill: "var(--accent)", opacity: 0.3 }} content={<ChartTooltipContent labelFormatter={(_, p) => (p?.[0]?.payload as { name?: string })?.name ?? ""} />} />
          <Bar dataKey="occupied" stackId="beds" fill="var(--color-occupied)" radius={[4, 0, 0, 4]} className={onOpenResidence ? "cursor-pointer" : undefined}
            onClick={(d: any) => d?.payload && onOpenResidence?.({ id: d.payload.id, name: d.payload.name })} />
          <Bar dataKey="vacant" stackId="beds" fill="var(--color-vacant)" stroke="var(--border)" radius={[0, 4, 4, 0]} className={onOpenResidence ? "cursor-pointer" : undefined}
            onClick={(d: any) => d?.payload && onOpenResidence?.({ id: d.payload.id, name: d.payload.name })}>
            <LabelList dataKey="tag" content={OneLineLabel} />
          </Bar>
        </BarChart>
      </ChartContainer>
    </div>
  );
}

/** Recharts wraps tick and bar text to fit; these draw it on one line instead. */
function OneLineTick({ x, y, payload }: { x?: number; y?: number; payload?: { value?: string } }) {
  return <text x={x} y={y} dy={4} textAnchor="end" fontSize={12} className="fill-foreground">{payload?.value}</text>;
}

function OneLineLabel({ x, y, width, height, value }: { x?: number | string; y?: number | string; width?: number | string; height?: number | string; value?: unknown }) {
  const n = (v: number | string | undefined) => Number(v ?? 0);
  return (
    <text x={n(x) + n(width) + 8} y={n(y) + n(height) / 2} dy={4} fontSize={11} className="fill-foreground tabular-nums">{String(value ?? "")}</text>
  );
}
