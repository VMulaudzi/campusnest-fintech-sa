import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Download, Loader2, MapPin, RefreshCw } from "lucide-react";
import { downloadCSV } from "@/lib/table-export";
import { ResidenceGoogleMap } from "@/components/residence-google-map";
import {
  geocodeResidenceAddresses,
  getResidenceMap,
  type ResidencePin,
} from "@/lib/residence-map.functions";

export const Route = createFileRoute("/admin/residence-map")({
  head: () => ({
    meta: [
      { title: "Residence map — occupancy, maintenance, internet | Grow-Link" },
      {
        name: "description",
        content:
          "See every residence on a map with its occupancy, maintenance complaints, internet quality and student payment releases.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Residence map — Grow-Link" },
      {
        property: "og:description",
        content:
          "Live map of residences with occupancy, maintenance, internet quality and payment releases.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireModule module="residence_map">
      <ResidenceMapPage />
    </RequireModule>
  ),
});

const RATING: Record<
  string,
  { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
> = {
  good: { label: "Fast", variant: "default" },
  fair: { label: "Average", variant: "secondary" },
  poor: { label: "Poor", variant: "destructive" },
  unknown: { label: "No tests", variant: "outline" },
};

const money = (v: number) =>
  new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency: "ZAR",
    maximumFractionDigits: 0,
  }).format(v);

function ResidenceRow({ r }: { r: ResidencePin }) {
  const badge = RATING[r.internet.rating] ?? RATING["unknown"]!;
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">{r.name}</CardTitle>
            <CardDescription>{r.address ?? "No street address captured"}</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={badge.variant}>{badge.label}</Badge>
            {r.latitude == null && <Badge variant="outline">Not on the map</Badge>}
          </div>
        </div>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div>
          <p className="text-xs text-muted-foreground">Occupancy</p>
          <p className="text-lg font-semibold">
            {r.occupancy.occupied}/{r.occupancy.beds}
          </p>
          <p className="text-xs text-muted-foreground">
            {r.occupancy.ratePct == null ? "No beds captured" : `${r.occupancy.ratePct}% full`}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Maintenance</p>
          <p className="text-lg font-semibold">{r.maintenance.open} open</p>
          <p className="text-xs text-muted-foreground">
            {r.maintenance.urgent} urgent
            {r.maintenance.oldestOpenDays == null
              ? ""
              : ` · oldest ${r.maintenance.oldestOpenDays}d`}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Internet</p>
          <p className="text-lg font-semibold">
            {r.internet.medianDownload == null
              ? "—"
              : `${r.internet.medianDownload.toFixed(1)} Mbps`}
          </p>
          <p className="text-xs text-muted-foreground">
            {r.internet.medianUpload == null
              ? "no upload data"
              : `${r.internet.medianUpload.toFixed(1)} up`}{" "}
            · {r.internet.tests} test{r.internet.tests === 1 ? "" : "s"}
          </p>
          {r.internet.networks.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
              {r.internet.networks.map((net) => (
                <li key={`${net.ssid}-${net.accessPoint}`}>
                  WiFi {net.ssid} · point {net.accessPoint} ·{" "}
                  {net.avgDownload == null ? "—" : `${net.avgDownload.toFixed(1)} down`}
                  {net.avgUpload == null ? "" : ` / ${net.avgUpload.toFixed(1)} up`} Mbps (
                  {net.tests})
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Student releases</p>
          <p className="text-lg font-semibold">{money(r.payments.amount)}</p>
          <p className="text-xs text-muted-foreground">{r.payments.releases} payment(s)</p>
        </div>
      </CardContent>
    </Card>
  );
}

function ResidenceMapPage() {
  const load = useServerFn(getResidenceMap);
  const geocode = useServerFn(geocodeResidenceAddresses);
  const [days, setDays] = useState("30");
  const [search, setSearch] = useState("");
  const [placing, setPlacing] = useState(false);

  const query = useQuery({
    queryKey: ["residence-map", days],
    queryFn: () => load({ data: { days: Number(days) } }),
  });

  const residences = useMemo(() => {
    const list = query.data?.residences ?? [];
    const term = search.trim().toLowerCase();
    return term
      ? list.filter((r) => `${r.name} ${r.address ?? ""}`.toLowerCase().includes(term))
      : list;
  }, [query.data, search]);

  const placeOnMap = async () => {
    setPlacing(true);
    try {
      const results = await geocode({ data: {} });
      const ok = results.filter((r) => r.ok).length;
      toast.success(
        results.length === 0
          ? "Every residence with an address is already on the map."
          : `${ok} of ${results.length} residence(s) placed on the map.`,
      );
      if (results.some((r) => !r.ok)) {
        toast.message("Some addresses could not be found", {
          description: results
            .filter((r) => !r.ok)
            .slice(0, 5)
            .map((r) => `${r.name}: ${r.message}`)
            .join(" · "),
        });
      }
      await query.refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The addresses could not be looked up.");
    } finally {
      setPlacing(false);
    }
  };

  const exportCsv = () => {
    downloadCSV<ResidencePin>("residence-map", residences, [
      { header: "Residence", value: (r) => r.name },
      { header: "Address", value: (r) => r.address ?? "" },
      { header: "Beds", value: (r) => r.occupancy.beds },
      { header: "Occupied", value: (r) => r.occupancy.occupied },
      { header: "Occupancy %", value: (r) => r.occupancy.ratePct ?? "" },
      { header: "Open maintenance", value: (r) => r.maintenance.open },
      { header: "Urgent maintenance", value: (r) => r.maintenance.urgent },
      { header: "Median download Mbps", value: (r) => r.internet.medianDownload ?? "" },
      { header: "Median upload Mbps", value: (r) => r.internet.medianUpload ?? "" },
      { header: "Internet rating", value: (r) => RATING[r.internet.rating]?.label ?? "" },
      {
        header: "WiFi networks (SSID · access point)",
        value: (r) =>
          r.internet.networks
            .map((net) => `${net.ssid} · ${net.accessPoint} (${net.avgDownload ?? "—"} Mbps)`)
            .join(" | "),
      },
      { header: "Payment releases", value: (r) => r.payments.releases },
      { header: "Release amount", value: (r) => r.payments.amount },
    ]);
  };

  const totals = query.data?.totals;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Residence map"
        description="Every residence on one map with occupancy, maintenance complaints, internet quality and student payment releases."
      />

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 pt-6">
          <div className="space-y-1">
            <Label htmlFor="map-window">Period</Label>
            <Select value={days} onValueChange={setDays}>
              <SelectTrigger id="map-window" className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7">Last 7 days</SelectItem>
                <SelectItem value="30">Last 30 days</SelectItem>
                <SelectItem value="90">Last 90 days</SelectItem>
                <SelectItem value="365">Last 12 months</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="map-search">Search</Label>
            <Input
              id="map-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Residence or address"
              className="w-[220px]"
            />
          </div>
          <Button variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>
            {query.isFetching ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="mr-2 h-4 w-4" />
            )}
            Refresh
          </Button>
          <Button variant="outline" onClick={placeOnMap} disabled={placing}>
            {placing ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <MapPin className="mr-2 h-4 w-4" />
            )}
            Place missing addresses
          </Button>
          <Button variant="outline" onClick={exportCsv} disabled={residences.length === 0}>
            <Download className="mr-2 h-4 w-4" /> Download CSV
          </Button>
        </CardContent>
      </Card>

      {totals && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              label: "Residences",
              value: `${totals.residences}`,
              note: `${totals.mapped} on the map`,
            },
            {
              label: "Beds filled",
              value: `${totals.occupied}/${totals.beds}`,
              note: totals.beds
                ? `${Math.round((totals.occupied / totals.beds) * 100)}% full`
                : "No beds captured",
            },
            {
              label: "Open complaints",
              value: `${totals.openMaintenance}`,
              note: "Across all residences",
            },
            {
              label: "Poor internet",
              value: `${totals.poorInternet}`,
              note: "Residences below 10 Mbps",
            },
            {
              label: "Student releases",
              value: money(totals.releaseAmount),
              note: `Last ${days} days`,
            },
          ].map((c) => (
            <Card key={c.label}>
              <CardContent className="pt-6">
                <p className="text-xs text-muted-foreground">{c.label}</p>
                <p className="text-2xl font-semibold">{c.value}</p>
                <p className="text-xs text-muted-foreground">{c.note}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Map</CardTitle>
          <CardDescription>
            Green pins have fast internet, amber average and red poor. Click a pin for the full
            summary.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ResidenceGoogleMap residences={residences} />
          {query.data && totals && totals.mapped === 0 && (
            <p className="mt-3 text-sm text-muted-foreground">
              No residence has map coordinates yet. Use “Place missing addresses” to look them up
              from the captured street addresses.
            </p>
          )}
        </CardContent>
      </Card>

      <div className="space-y-4">
        {query.isLoading && <p className="text-sm text-muted-foreground">Loading residences…</p>}
        {!query.isLoading && residences.length === 0 && (
          <p className="text-sm text-muted-foreground">No residences match this search.</p>
        )}
        {residences.map((r) => (
          <ResidenceRow key={r.id} r={r} />
        ))}
      </div>
    </div>
  );
}
