import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getBuildingDrilldown,
  type DrillRow,
} from "@/lib/maintenance-building-drilldown.functions";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, Download } from "lucide-react";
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
const money = (n: number) => `R${n.toLocaleString("en-ZA", { maximumFractionDigits: 0 })}`;

function DrillTable({
  rows,
  unit,
  translate,
}: {
  rows: DrillRow[];
  unit: string;
  translate?: boolean;
}) {
  if (rows.length === 0)
    return <p className="text-sm text-muted-foreground">Nothing recorded for this period.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[680px] text-sm">
        <caption className="sr-only">{unit} driving maintenance demand</caption>
        <thead>
          <tr className="border-b text-left text-xs uppercase text-muted-foreground">
            <th scope="col" className="py-2 pr-3">
              {unit}
            </th>
            <th scope="col" className="py-2 pr-3">
              Total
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
              Last reported
            </th>
            <th scope="col" className="py-2">
              Spend
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b last:border-0">
              <td className="py-2 pr-3">
                <span className="font-medium">
                  {translate ? (CATEGORY_LABELS[r.label] ?? r.label) : r.label}
                </span>
                {r.sublabel ? (
                  <span className="block text-xs text-muted-foreground">{r.sublabel}</span>
                ) : null}
              </td>
              <td className="py-2 pr-3">{r.total}</td>
              <td className="py-2 pr-3 font-medium">{r.open}</td>
              <td className="py-2 pr-3">{r.closed}</td>
              <td className="py-2 pr-3">
                {r.urgent > 0 ? (
                  <Badge variant="destructive">{r.urgent}</Badge>
                ) : (
                  <span className="text-muted-foreground">0</span>
                )}
              </td>
              <td className="py-2 pr-3">{r.avgDaysToClose ?? "—"}</td>
              <td className="py-2 pr-3 text-muted-foreground">
                {r.lastReportedDays === null ? "—" : `${r.lastReportedDays}d ago`}
              </td>
              <td className="py-2">{money(r.cost)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Drill-down for a single building ranking: shows the rooms, common areas,
 * item categories and services driving its open, closed and urgent counts.
 */
export function BuildingDrilldownDialog({
  accommodationId,
  months,
  open,
  onOpenChange,
}: {
  accommodationId: string | null;
  months: number;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const load = useServerFn(getBuildingDrilldown);
  const q = useQuery({
    queryKey: ["maintenance-building-drilldown", accommodationId, months],
    queryFn: () => load({ data: { accommodationId: accommodationId as string, months } }),
    enabled: open && !!accommodationId,
  });
  const d = q.data;

  const exportCsv = () => {
    if (!d) return;
    const rows = [
      ...d.rooms.map((r) => ({ group: "Room", ...r })),
      ...d.commonAreas.map((r) => ({ group: "Common area", ...r })),
      ...d.items.map((r) => ({ group: "Item category", ...r })),
      ...d.services.map((r) => ({ group: "Service provider", ...r })),
    ];
    downloadCSV(
      `growlink-maintenance-drilldown-${d.building.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      rows,
      [
        { header: "Group", value: (r) => r.group },
        {
          header: "Name",
          value: (r) =>
            r.group === "Item category" ? (CATEGORY_LABELS[r.label] ?? r.label) : r.label,
        },
        { header: "Detail", value: (r) => r.sublabel ?? "" },
        { header: "Total", value: (r) => r.total },
        { header: "Open", value: (r) => r.open },
        { header: "Closed", value: (r) => r.closed },
        { header: "Urgent", value: (r) => r.urgent },
        { header: "Avg days to close", value: (r) => r.avgDaysToClose ?? "" },
        { header: "Last reported (days)", value: (r) => r.lastReportedDays ?? "" },
        { header: "Spend (R)", value: (r) => r.cost },
      ],
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-words">{d?.building ?? "Building breakdown"}</DialogTitle>
          <DialogDescription>
            What is driving this building's maintenance score over the last {months} month
            {months === 1 ? "" : "s"}.
          </DialogDescription>
        </DialogHeader>

        {q.isLoading ? (
          <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading breakdown…
          </div>
        ) : q.isError ? (
          <p className="py-6 text-sm text-destructive">{(q.error as Error).message}</p>
        ) : d ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                { label: "Total", value: d.totals.total },
                { label: "Open", value: d.totals.open },
                { label: "Closed", value: d.totals.closed },
                { label: "Urgent", value: d.totals.urgent },
                { label: "Spend", value: money(d.totals.cost) },
              ].map((k) => (
                <div key={k.label} className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">{k.label}</p>
                  <p className="text-lg font-semibold">{k.value}</p>
                </div>
              ))}
            </div>

            <Tabs defaultValue="rooms">
              <TabsList className="flex flex-wrap">
                <TabsTrigger value="rooms">Rooms</TabsTrigger>
                <TabsTrigger value="areas">Common areas</TabsTrigger>
                <TabsTrigger value="items">Items</TabsTrigger>
                <TabsTrigger value="services">Services</TabsTrigger>
                <TabsTrigger value="open">Open queue</TabsTrigger>
              </TabsList>
              <TabsContent value="rooms" className="mt-4">
                <DrillTable rows={d.rooms} unit="Room" />
              </TabsContent>
              <TabsContent value="areas" className="mt-4">
                <DrillTable rows={d.commonAreas} unit="Common area" />
              </TabsContent>
              <TabsContent value="items" className="mt-4">
                <DrillTable rows={d.items} unit="Item category" translate />
              </TabsContent>
              <TabsContent value="services" className="mt-4">
                <DrillTable rows={d.services} unit="Service provider" />
              </TabsContent>
              <TabsContent value="open" className="mt-4">
                {d.recentOpen.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No open requests for this building.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {d.recentOpen.map((r) => (
                      <li
                        key={r.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium">{r.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {r.location} · {CATEGORY_LABELS[r.category] ?? r.category} ·{" "}
                            {r.status.replace("_", " ")}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {r.priority === "urgent" ? (
                            <Badge variant="destructive">Urgent</Badge>
                          ) : null}
                          <span className="text-xs text-muted-foreground">{r.ageDays}d old</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </TabsContent>
            </Tabs>

            <Button variant="outline" onClick={exportCsv}>
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              Export breakdown CSV
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
