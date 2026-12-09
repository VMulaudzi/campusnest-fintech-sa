import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save, Trash2, Wifi } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMyRoles } from "@/lib/rbac";
import {
  WIFI_POINTS,
  WIFI_POINT_SUGGESTIONS,
  wifiEntryError,
  wifiOutcome,
  type WifiTest,
} from "@/lib/accreditation-wifi";

export const wifiTestsKey = (appId: string) => ["accreditation_wifi_tests", appId] as const;

export function useWifiTests(appId: string) {
  return useQuery({
    queryKey: wifiTestsKey(appId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_wifi_tests")
        .select("id, point_no, location, download_mbps, upload_mbps, ping_ms, tested_at")
        .eq("application_id", appId)
        .order("point_no");
      if (error) throw error;
      return (data ?? []) as WifiTest[];
    },
  });
}

/** Speed-test results from 4 points in the residence; the checklist status is calculated from them. */
export function AccreditationWifiPoints({
  appId,
  minDownload,
}: {
  appId: string;
  minDownload: number;
}) {
  const q = useWifiTests(appId);
  const roles = useMyRoles();
  const canEdit = (roles.data ?? []).some((r) => r === "super_admin" || r === "university_staff");
  const tests = q.data ?? [];
  const outcome = wifiOutcome(tests, minDownload);
  const listId = `wifi-places-${appId}`;

  return (
    <div className="mt-2 max-w-2xl rounded-md border border-border bg-muted/30 p-2 text-xs">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Wifi className="h-4 w-4 text-primary" />
        <span className="font-semibold">Speed test at {WIFI_POINTS} points</span>
        <span className="text-muted-foreground">
          · every point needs at least {minDownload} Mbps download
        </span>
        <span className="ml-auto text-muted-foreground">
          {outcome.recorded}/{WIFI_POINTS} recorded
          {outcome.lowestDownload !== null &&
            ` · slowest ${outcome.lowestDownload} Mbps · average ${outcome.averageDownload} Mbps`}
        </span>
      </div>
      <datalist id={listId}>
        {WIFI_POINT_SUGGESTIONS.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      {q.isLoading ? (
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      ) : (
        <div className="space-y-1.5">
          <div className="hidden grid-cols-[2rem_1fr_5.5rem_5.5rem_5rem_4.5rem] gap-1.5 px-0.5 text-[11px] text-muted-foreground sm:grid">
            <span>Point</span>
            <span>Where in the residence</span>
            <span>Download Mbps</span>
            <span>Upload Mbps</span>
            <span>Ping ms</span>
            <span />
          </div>
          {Array.from({ length: WIFI_POINTS }, (_, i) => i + 1).map((n) => (
            <PointRow
              key={`${n}-${tests.find((t) => t.point_no === n)?.id ?? "new"}`}
              appId={appId}
              pointNo={n}
              test={tests.find((t) => t.point_no === n)}
              minDownload={minDownload}
              canEdit={canEdit}
              listId={listId}
            />
          ))}
        </div>
      )}
      {outcome.failingPoints.length > 0 && (
        <p className="mt-2 text-destructive">
          Below {minDownload} Mbps at point{outcome.failingPoints.length === 1 ? "" : "s"}{" "}
          {outcome.failingPoints.join(", ")}.
        </p>
      )}
      {!canEdit && (
        <p className="mt-2 text-muted-foreground">
          University staff or Grow-Link record these during the inspection.
        </p>
      )}
    </div>
  );
}

function PointRow({
  appId,
  pointNo,
  test,
  minDownload,
  canEdit,
  listId,
}: {
  appId: string;
  pointNo: number;
  test?: WifiTest;
  minDownload: number;
  canEdit: boolean;
  listId: string;
}) {
  const qc = useQueryClient();
  const [location, setLocation] = useState(test?.location ?? "");
  const [download, setDownload] = useState(test ? String(test.download_mbps) : "");
  const [upload, setUpload] = useState(test?.upload_mbps != null ? String(test.upload_mbps) : "");
  const [ping, setPing] = useState(test?.ping_ms != null ? String(test.ping_ms) : "");
  const dirty =
    location !== (test?.location ?? "") ||
    download !== (test ? String(test.download_mbps) : "") ||
    upload !== (test?.upload_mbps != null ? String(test.upload_mbps) : "") ||
    ping !== (test?.ping_ms != null ? String(test.ping_ms) : "");

  const refresh = () => {
    qc.invalidateQueries({ queryKey: wifiTestsKey(appId) });
    qc.invalidateQueries({ queryKey: ["accreditation_items", appId] });
  };
  const save = useMutation({
    mutationFn: async () => {
      const err = wifiEntryError({ location, download, upload, ping });
      if (err) throw new Error(err);
      const num = (s: string) => (s.trim() === "" ? null : Number(s));
      const row = {
        application_id: appId,
        point_no: pointNo,
        location: location.trim(),
        download_mbps: Number(download),
        upload_mbps: num(upload),
        ping_ms: num(ping),
        tested_at: new Date().toISOString(),
      };
      const { error } = await supabase
        .from("accreditation_wifi_tests")
        .upsert(row as never, { onConflict: "application_id,point_no" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`Point ${pointNo} saved`);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async () => {
      if (!test?.id) return;
      const { error } = await supabase.from("accreditation_wifi_tests").delete().eq("id", test.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`Point ${pointNo} cleared`);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const low = test && Number(test.download_mbps) < minDownload;
  return (
    <div className="grid grid-cols-2 items-center gap-1.5 rounded border border-border/60 bg-background p-1.5 sm:grid-cols-[2rem_1fr_5.5rem_5.5rem_5rem_4.5rem] sm:border-0 sm:bg-transparent sm:p-0">
      <span
        className={`col-span-2 font-semibold sm:col-span-1 ${low ? "text-destructive" : test ? "text-success-ink" : "text-muted-foreground"}`}
      >
        {pointNo}
      </span>
      <Input
        className="col-span-2 h-8 sm:col-span-1"
        list={listId}
        disabled={!canEdit}
        value={location}
        maxLength={120}
        aria-label={`Point ${pointNo} — where in the residence`}
        placeholder={WIFI_POINT_SUGGESTIONS[pointNo - 1]}
        onChange={(e) => setLocation(e.target.value)}
      />
      <Input
        className={`h-8 ${low ? "border-destructive text-destructive" : ""}`}
        type="number"
        min={0}
        step="0.1"
        inputMode="decimal"
        disabled={!canEdit}
        value={download}
        aria-label={`Point ${pointNo} download Mbps`}
        placeholder="Down"
        onChange={(e) => setDownload(e.target.value)}
      />
      <Input
        className="h-8"
        type="number"
        min={0}
        step="0.1"
        inputMode="decimal"
        disabled={!canEdit}
        value={upload}
        aria-label={`Point ${pointNo} upload Mbps`}
        placeholder="Up"
        onChange={(e) => setUpload(e.target.value)}
      />
      <Input
        className="h-8"
        type="number"
        min={0}
        step="1"
        inputMode="numeric"
        disabled={!canEdit}
        value={ping}
        aria-label={`Point ${pointNo} ping ms`}
        placeholder="ms"
        onChange={(e) => setPing(e.target.value)}
      />
      {canEdit ? (
        <div className="flex gap-0.5">
          <Button
            type="button"
            size="icon"
            variant={dirty ? "default" : "ghost"}
            className="h-8 w-8"
            disabled={!dirty || save.isPending}
            aria-label={`Save point ${pointNo}`}
            onClick={() => save.mutate()}
          >
            {save.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
          </Button>
          {test && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              disabled={remove.isPending}
              aria-label={`Clear point ${pointNo}`}
              onClick={() => remove.mutate()}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      ) : (
        <span />
      )}
    </div>
  );
}
