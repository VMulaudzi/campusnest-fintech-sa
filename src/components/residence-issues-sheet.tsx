import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  WIFI_MIN_MBPS,
  ageDays,
  isOverdue,
  isResolved,
  residenceStats,
  type IssueRow,
  type SpeedRow,
} from "@/lib/residence-issue-stats";

const fmt = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString("en-ZA", { dateStyle: "medium" }) : "—";
const label = (s: string) => s.replace(/_/g, " ");

function downloadCsv(name: string, rows: IssueRow[]) {
  const head = [
    "Title",
    "Category",
    "Priority",
    "Status",
    "Reported",
    "Resolved",
    "Days",
    "Resolution note",
  ];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const body = rows.map((r) =>
    [
      r.title,
      r.category,
      r.priority,
      label(r.status),
      fmt(r.created_at),
      fmt(r.completed_at),
      ageDays(r),
      r.provider_notes,
    ]
      .map(esc)
      .join(","),
  );
  const blob = new Blob([[head.join(","), ...body].join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name.replace(/[^\w]+/g, "-")}-issues.csv`;
  a.click();
}

type Filter = "all" | "open" | "overdue" | "resolved";

/** Every issue at one residence — opened by clicking a residence on the housing dashboard. */
export function ResidenceIssuesSheet({
  residence,
  issues,
  speeds,
  onClose,
}: {
  residence: { id: string; name: string } | null;
  issues: IssueRow[];
  speeds: SpeedRow[];
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const mine = useMemo(
    () =>
      issues
        .filter((i) => i.accommodation_id === residence?.id)
        .sort(
          (a, b) =>
            Number(isResolved(a)) - Number(isResolved(b)) ||
            Number(isOverdue(b)) - Number(isOverdue(a)) ||
            b.created_at.localeCompare(a.created_at),
        ),
    [issues, residence],
  );
  const s = residenceStats(
    mine,
    speeds.filter((x) => x.accommodation_id === residence?.id),
  );
  const shown = mine.filter(
    (i) =>
      filter === "all" ||
      (filter === "resolved"
        ? isResolved(i)
        : filter === "overdue"
          ? isOverdue(i)
          : !isResolved(i)),
  );

  return (
    <Sheet
      open={!!residence}
      onOpenChange={(o) => {
        if (!o) {
          onClose();
          setFilter("all");
        }
      }}
    >
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle className="pr-6">{residence?.name}: all issues</SheetTitle>
          <SheetDescription>
            Every issue students raised in the last six months, what the provider did, and how long
            it took.
          </SheetDescription>
        </SheetHeader>
        <div className="mt-4 grid grid-cols-4 gap-2 text-center">
          {[
            ["Reported", s.total],
            ["Outstanding", s.open],
            ["Overdue", s.overdue],
            ["Days to fix", s.avgFixDays ?? "—"],
          ].map(([l, v]) => (
            <div key={String(l)} className="rounded-lg border bg-card p-2">
              <div className="font-serif text-xl">{v}</div>
              <div className="text-[11px] text-muted-foreground">{l}</div>
            </div>
          ))}
        </div>
        {s.avgWifi != null && (
          <p className="mt-2 text-xs text-muted-foreground">
            Wi-Fi average {s.avgWifi} Mbps · {s.wifiBelowPct}% of tests below the {WIFI_MIN_MBPS}{" "}
            Mbps minimum (last 90 days)
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={filter}
            onValueChange={(v) => v && setFilter(v as Filter)}
          >
            <ToggleGroupItem value="all">All</ToggleGroupItem>
            <ToggleGroupItem value="open">Outstanding</ToggleGroupItem>
            <ToggleGroupItem value="overdue">Overdue</ToggleGroupItem>
            <ToggleGroupItem value="resolved">Resolved</ToggleGroupItem>
          </ToggleGroup>
          <Button
            size="sm"
            variant="outline"
            onClick={() => residence && downloadCsv(residence.name, mine)}
          >
            <Download className="mr-1 h-4 w-4" />
            Download
          </Button>
        </div>
        <ul className="mt-3 space-y-2">
          {shown.length === 0 ? (
            <li className="rounded-lg border p-4 text-center text-sm text-muted-foreground">
              No issues in this view.
            </li>
          ) : (
            shown.map((i) => (
              <li key={i.id} className="rounded-lg border bg-card p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-medium">{i.title}</span>
                  {isResolved(i) ? (
                    <Badge className="shrink-0 capitalize">{label(i.status)}</Badge>
                  ) : isOverdue(i) ? (
                    <Badge variant="destructive" className="shrink-0 capitalize">
                      {label(i.status)} · overdue
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="shrink-0 capitalize">
                      {label(i.status)}
                    </Badge>
                  )}
                </div>
                <div className="mt-1 text-xs capitalize text-muted-foreground">
                  {i.category === "ict" ? "Wi-Fi / ICT" : label(i.category)} · {i.priority} priority
                  · reported {fmt(i.created_at)} ·{" "}
                  {isResolved(i) ? `fixed in ${ageDays(i)} days` : `open ${ageDays(i)} days`}
                </div>
                {i.provider_notes && (
                  <p className="mt-2 rounded-md bg-muted/50 p-2 text-xs">{i.provider_notes}</p>
                )}
              </li>
            ))
          )}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
