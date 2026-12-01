import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Activity, ExternalLink, ImageUp, Loader2, RotateCcw, Wifi, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { saveSpeedTest, type Satisfaction } from "@/lib/internet-speed.functions";
import { runSpeedMeasurement, type SpeedMeasurement, type SpeedProgress } from "@/lib/speed-measure";

const fmt = (v: number | null, unit: string, digits = 1) =>
  v == null ? "—" : `${v.toFixed(digits)} ${unit}`;

const mb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** The fixed checking window a result falls into, e.g. 18:30–18:40. */
function intervalWindow(iso: string, minutes: number) {
  const ms = minutes * 60_000;
  const start = new Date(Math.floor(new Date(iso).getTime() / ms) * ms);
  const end = new Date(start.getTime() + ms);
  const f = (d: Date) => d.toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" });
  return {
    label: `${f(start)} – ${f(end)}`,
    date: start.toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" }),
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
}

const SATISFACTION_OPTIONS: Array<{ value: Satisfaction; label: string; hint: string }> = [
  { value: "excellent", label: "Excellent", hint: "Fast and smooth" },
  { value: "good", label: "Good", hint: "Fine for everyday use" },
  { value: "poor", label: "Poor", hint: "Slow or unreliable" },
];

/** Tick boxes for the tester's own verdict — one choice at a time. */
function SatisfactionPicker({
  value,
  onChange,
}: {
  value: Satisfaction | null;
  onChange: (v: Satisfaction | null) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Are you happy with this result?</legend>
      <div className="flex flex-wrap gap-2">
        {SATISFACTION_OPTIONS.map((opt) => {
          const checked = value === opt.value;
          return (
            <label
              key={opt.value}
              className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors ${
                checked ? "border-primary bg-primary/10 font-medium" : "hover:bg-muted/50"
              }`}
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={checked}
                onChange={() => onChange(checked ? null : opt.value)}
              />
              <span>
                {opt.label}
                <span className="block text-xs font-normal text-muted-foreground">{opt.hint}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function delta(current: number | null, previous: number | null) {
  if (current == null || previous == null) return null;
  const diff = current - previous;
  const sign = diff > 0 ? "+" : "";
  return `${sign}${diff.toFixed(1)}`;
}

function MetricRow({
  label,
  unit,
  current,
  previous,
  higherIsBetter = true,
  digits = 1,
}: {
  label: string;
  unit: string;
  current: number | null;
  previous: number | null;
  higherIsBetter?: boolean;
  digits?: number;
}) {
  const d = delta(current, previous);
  const better =
    current == null || previous == null
      ? null
      : higherIsBetter
        ? current >= previous
        : current <= previous;
  return (
    <tr className="border-b last:border-0">
      <th scope="row" className="py-2 pr-4 text-left font-medium">
        {label}
      </th>
      <td className="py-2 pr-4 tabular-nums">{fmt(current, unit, digits)}</td>
      <td className="py-2 pr-4 tabular-nums text-muted-foreground">{fmt(previous, unit, digits)}</td>
      <td className={`py-2 tabular-nums ${better == null ? "text-muted-foreground" : better ? "text-emerald-600" : "text-destructive"}`}>
        {d == null ? "—" : `${d} ${unit}`}
      </td>
    </tr>
  );
}

export function SpeedTestRunner({
  accommodationId,
  roomId = null,
  buildingLabel,
  roomLabel = null,
  testerRole = "student",
  unsaved = false,
  thresholdMbps = 10,
  thresholdIntervalMinutes = 10,
  onSaved,
}: {
  accommodationId: string | null;
  roomId?: string | null;
  buildingLabel: string;
  roomLabel?: string | null;
  testerRole?: "student" | "provider" | "staff";
  /** Run the test for checking only — the result is shown but never stored. */
  unsaved?: boolean;
  thresholdMbps?: number;
  thresholdIntervalMinutes?: number;
  onSaved?: () => void;
}) {
  const save = useServerFn(saveSpeedTest);
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<SpeedProgress | null>(null);
  const [result, setResult] = useState<SpeedMeasurement | null>(null);
  const [previous, setPrevious] = useState<SpeedMeasurement | null>(null);
  const [connectionType, setConnectionType] = useState<"wifi" | "ethernet" | "mobile">("wifi");
  const [locationNote, setLocationNote] = useState("");
  const [wifiSsid, setWifiSsid] = useState("");
  const [accessPoint, setAccessPoint] = useState("");
  const [remembered, setRemembered] = useState(false);
  const [manualDown, setManualDown] = useState("");
  const [manualUp, setManualUp] = useState("");
  const [manualPing, setManualPing] = useState("");
  const [manualJitter, setManualJitter] = useState("");
  const [shotFile, setShotFile] = useState<File | null>(null);
  const [shotPreview, setShotPreview] = useState<string | null>(null);
  const shotInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!shotFile) { setShotPreview(null); return; }
    const url = URL.createObjectURL(shotFile);
    setShotPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [shotFile]);

  const pickShot = (file: File | null) => {
    if (file && !file.type.startsWith("image/")) {
      toast.error("Choose a screenshot image (PNG or JPG).");
      return;
    }
    setShotFile(file);
    if (shotInputRef.current) shotInputRef.current.value = "";
  };
  const [savingManual, setSavingManual] = useState(false);
  const [satisfaction, setSatisfaction] = useState<Satisfaction | null>(null);

  const networkMemoryKey = `growlink.network.${accommodationId ?? "current-connection"}`;

  // Browsers never expose the WiFi/AP name to a web page, so we remember the last
  // network details entered on this device for this residence and prefill them.
  useEffect(() => {
    if (typeof globalThis.localStorage === "undefined") return;
    try {
      const raw = globalThis.localStorage.getItem(networkMemoryKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        wifiSsid?: string;
        accessPoint?: string;
        connectionType?: "wifi" | "ethernet" | "mobile";
      };
      if (saved.wifiSsid) setWifiSsid(saved.wifiSsid);
      if (saved.accessPoint) setAccessPoint(saved.accessPoint);
      if (saved.connectionType) setConnectionType(saved.connectionType);
      if (saved.wifiSsid || saved.accessPoint) setRemembered(true);
    } catch {
      /* ignore unreadable memory */
    }
  }, [networkMemoryKey]);

  // Detect whether this device is on mobile data or a fixed line where the browser allows it.
  useEffect(() => {
    if (typeof navigator === "undefined") return;
    const conn = (navigator as unknown as { connection?: { type?: string } }).connection;
    const type = conn?.type;
    if (type === "cellular") setConnectionType("mobile");
    else if (type === "ethernet") setConnectionType("ethernet");
    else if (type === "wifi") setConnectionType("wifi");
  }, []);

  const rememberNetwork = () => {
    if (typeof globalThis.localStorage === "undefined") return;
    try {
      globalThis.localStorage.setItem(
        networkMemoryKey,
        JSON.stringify({ wifiSsid, accessPoint, connectionType }),
      );
    } catch {
      /* storage unavailable */
    }
  };


  const runTest = async () => {
    rememberNetwork();
    setRunning(true);
    setProgress({ phase: "latency", pct: 2, liveMbps: null });
    try {
      const measurement = await runSpeedMeasurement(setProgress);
      setPrevious(result);
      setResult(measurement);
    } catch {
      toast.error("The test could not finish. Check your connection and try again.");
    } finally {
      setRunning(false);
      setProgress(null);
    }
  };

  const saveResult = async () => {
    if (!result || !accommodationId) return;
    setSaving(true);
    try {
      await save({
        data: {
          accommodationId,
          roomId,
          downloadMbps: result.downloadMbps,
          uploadMbps: result.uploadMbps,
          latencyMs: result.latencyMs,
          jitterMs: result.jitterMs,
          packetLossPct: result.packetLossPct,
          connectionType,
          locationNote: locationNote || (roomLabel ? `Room ${roomLabel}` : null),
          wifiSsid: wifiSsid || null,
          accessPoint: accessPoint || null,
          deviceLabel: typeof navigator === "undefined" ? null : navigator.userAgent.slice(0, 180),
          testerRole,
          satisfaction,
        },
      });
      toast.success("Speed test saved. Your residence team can now see it.");
      setPrevious(null);
      setResult(null);
      setLocationNote("");
      setSatisfaction(null);
      onSaved?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The result could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const saveManual = async () => {
    const down = Number(manualDown);
    if (!accommodationId || !Number.isFinite(down) || down <= 0) {
      toast.error("Type the download speed from Speedtest first.");
      return;
    }
    if (!shotFile) {
      toast.error("Attach a screenshot of your Speedtest result.");
      return;
    }
    const up = manualUp.trim() === "" ? null : Number(manualUp);
    const ping = manualPing.trim() === "" ? null : Number(manualPing);
    const jit = manualJitter.trim() === "" ? null : Number(manualJitter);
    setSavingManual(true);
    try {
      const { data: me } = await supabase.auth.getUser();
      if (!me.user) throw new Error("Please sign in again.");
      const ext = (shotFile.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      const screenshotPath = `${me.user.id}/${crypto.randomUUID()}.${ext}`;
      const up1 = await supabase.storage.from("speedtest-screenshots").upload(screenshotPath, shotFile, { contentType: shotFile.type });
      if (up1.error) throw new Error(`Screenshot upload failed: ${up1.error.message}`);
      await save({
        data: {
          accommodationId,
          roomId,
          downloadMbps: down,
          uploadMbps: up != null && Number.isFinite(up) ? up : null,
          latencyMs: ping != null && Number.isFinite(ping) ? ping : null,
          jitterMs: jit != null && Number.isFinite(jit) ? jit : null,
          packetLossPct: null,
          connectionType,
          locationNote: locationNote || (roomLabel ? `Room ${roomLabel}` : null),
          wifiSsid: wifiSsid || null,
          accessPoint: accessPoint || null,
          deviceLabel: typeof navigator === "undefined" ? null : navigator.userAgent.slice(0, 180),
          testerRole,
          source: "manual",
          satisfaction,
          screenshotPath,
        },
      });
      toast.success("Speedtest result saved against this residence.");
      setSatisfaction(null);
      setManualDown("");
      setManualUp("");
      setManualPing("");
      setManualJitter("");
      pickShot(null);
      onSaved?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The result could not be saved.");
    } finally {
      setSavingManual(false);
    }
  };

  const window = result ? intervalWindow(result.finishedAt, thresholdIntervalMinutes) : null;
  const meetsTarget = result ? result.downloadMbps >= thresholdMbps : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wifi className="h-5 w-5" aria-hidden="true" /> Test the internet here
        </CardTitle>
        <CardDescription>
          Measures download speed, upload speed and delay at {buildingLabel}
          {roomLabel ? `, room ${roomLabel}` : ""}. It runs 6 download and 3 upload connections at
          the same time for about 15 seconds, the same way Speedtest measures a line, and can use
          100 MB or more of data on a fast connection.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="speed-connection">How are you connected?</Label>
            <Select value={connectionType} onValueChange={(v) => setConnectionType(v as typeof connectionType)}>
              <SelectTrigger id="speed-connection">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="wifi">Residence WiFi</SelectItem>
                <SelectItem value="ethernet">Network cable</SelectItem>
                <SelectItem value="mobile">Mobile data</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="speed-note">Where in the building? (optional)</Label>
            <Input
              id="speed-note"
              value={locationNote}
              onChange={(e) => setLocationNote(e.target.value)}
              placeholder="e.g. Room 214, study room, top floor"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="speed-ssid">WiFi network name (optional)</Label>
            <Input
              id="speed-ssid"
              value={wifiSsid}
              onChange={(e) => setWifiSsid(e.target.value)}
              placeholder="e.g. THIKHO"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="speed-ap">Access point you are on (optional)</Label>
            <Input
              id="speed-ap"
              value={accessPoint}
              onChange={(e) => setAccessPoint(e.target.value)}
              placeholder="e.g. AP-Block-B-2nd-floor"
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {remembered
            ? "Filled in from your last test on this device. Change it any time if you move to another network or access point."
            : "Phones and browsers keep the WiFi and access point name private, so type them in once — they will be filled in automatically next time."}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={runTest} disabled={running || (!accommodationId && !unsaved)}>
            {running ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Activity className="mr-2 h-4 w-4" />}
            {running ? "Testing…" : result ? "Run again" : "Start speed test"}
          </Button>
          {result && (
            <Button variant="outline" onClick={runTest} disabled={running}>
              <RotateCcw className="mr-2 h-4 w-4" /> Retest and compare
            </Button>
          )}
          <Button variant="ghost" asChild>
            <a href="https://www.speedtest.net/" target="_blank" rel="noopener noreferrer">
              Compare on Speedtest <ExternalLink className="ml-2 h-4 w-4" />
            </a>
          </Button>
        </div>

        {running && progress && (
          <div className="space-y-1">
            <Progress value={progress.pct} aria-label="Speed test progress" />
            <p className="text-xs text-muted-foreground">
              {progress.phase === "latency"
                ? "Checking delay…"
                : progress.phase === "download"
                  ? "Measuring download…"
                  : "Measuring upload…"}
              {progress.liveMbps != null ? ` ${progress.liveMbps.toFixed(1)} Mbps` : ""}
            </p>
          </div>
        )}

        {result && (
          <div className="space-y-4 rounded-lg border p-4">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <p className="text-xs text-muted-foreground">Download</p>
                <p className="text-2xl font-semibold">{fmt(result.downloadMbps, "Mbps")}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Upload</p>
                <p className="text-2xl font-semibold">{fmt(result.uploadMbps, "Mbps")}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Delay (latency)</p>
                <p className="text-2xl font-semibold">{fmt(result.latencyMs, "ms", 0)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Jitter (stability)</p>
                <p className="text-2xl font-semibold">{fmt(result.jitterMs, "ms")}</p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <caption className="sr-only">This test compared with the previous one</caption>
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th scope="col" className="py-2 pr-4">Measurement</th>
                    <th scope="col" className="py-2 pr-4">This test</th>
                    <th scope="col" className="py-2 pr-4">Previous test</th>
                    <th scope="col" className="py-2">Change</th>
                  </tr>
                </thead>
                <tbody>
                  <MetricRow label="Download" unit="Mbps" current={result.downloadMbps} previous={previous?.downloadMbps ?? null} />
                  <MetricRow label="Upload" unit="Mbps" current={result.uploadMbps} previous={previous?.uploadMbps ?? null} />
                  <MetricRow label="Delay (latency)" unit="ms" current={result.latencyMs} previous={previous?.latencyMs ?? null} higherIsBetter={false} digits={0} />
                  <MetricRow label="Jitter" unit="ms" current={result.jitterMs} previous={previous?.jitterMs ?? null} higherIsBetter={false} />
                  <MetricRow label="Dropped checks" unit="%" current={result.packetLossPct} previous={previous?.packetLossPct ?? null} higherIsBetter={false} digits={0} />
                </tbody>
              </table>
            </div>

            <div className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground space-y-1">
              <p>
                Ran {time(result.startedAt)} – {time(result.finishedAt)} ({(result.durationMs / 1000).toFixed(1)} s),
                {" "}{result.downloadStreams} download and {result.uploadStreams} upload connections,
                {" "}{mb(result.bytesDownloaded)} down / {mb(result.bytesUploaded)} up.
              </p>
              <p>
                Measured against{" "}
                {result.server === "cloudflare"
                  ? "Cloudflare's global speed network, the same kind of nearby server Speedtest uses"
                  : "our own residence server (Cloudflare was unreachable on this network)"}
                .
              </p>
              {window && (
                <p>
                  Checked against the {thresholdMbps} Mbps target for the {thresholdIntervalMinutes}-minute
                  window {window.label} on {window.date} —{" "}
                  {meetsTarget ? "above target" : "below target, this window can raise an alert"}.
                </p>
              )}
            </div>

            {unsaved ? (
              <p className="text-sm text-muted-foreground">
                Check only — this result is not stored against any residence.
              </p>
            ) : (
              <div className="space-y-3">
                <SatisfactionPicker value={satisfaction} onChange={setSatisfaction} />
                <Button onClick={saveResult} disabled={saving}>
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save this result
                </Button>
              </div>
            )}
          </div>
        )}

        {!unsaved && accommodationId && (
          <div className="space-y-3 rounded-lg border border-dashed p-4">
            <div>
              <h3 className="text-sm font-medium">Official Speedtest result</h3>
              <p className="text-xs text-muted-foreground">
                Start the test on Speedtest, then type the figures here. They are saved against this
                residence and your profile, and appear in the housing history and reports.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="manual-down">Download (Mbps)</Label>
                <Input
                  id="manual-down"
                  inputMode="decimal"
                  value={manualDown}
                  onChange={(e) => setManualDown(e.target.value)}
                  placeholder="e.g. 48.3"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="manual-up">Upload (Mbps)</Label>
                <Input
                  id="manual-up"
                  inputMode="decimal"
                  value={manualUp}
                  onChange={(e) => setManualUp(e.target.value)}
                  placeholder="e.g. 12.0"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="manual-ping">Ping (ms)</Label>
                <Input
                  id="manual-ping"
                  inputMode="decimal"
                  value={manualPing}
                  onChange={(e) => setManualPing(e.target.value)}
                  placeholder="e.g. 18"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="manual-jitter">Jitter (ms)</Label>
                <Input
                  id="manual-jitter"
                  inputMode="decimal"
                  value={manualJitter}
                  onChange={(e) => setManualJitter(e.target.value)}
                  placeholder="e.g. 4.2"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="manual-shot">Screenshot of your Speedtest result (required)</Label>
              <p className="text-xs text-muted-foreground">
                Take a screenshot of the Speedtest result on your phone, then upload it here.
              </p>
              <input
                ref={shotInputRef}
                id="manual-shot"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/heic,image/*"
                className="sr-only"
                onChange={(e) => pickShot(e.target.files?.[0] ?? null)}
              />
              {shotFile && shotPreview ? (
                <div className="flex items-center gap-3 rounded-md border bg-muted/40 p-2">
                  <img src={shotPreview} alt="Your Speedtest screenshot" className="h-16 w-16 rounded border object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{shotFile.name}</p>
                    <button type="button" className="text-xs text-primary underline" onClick={() => shotInputRef.current?.click()}>
                      Change screenshot
                    </button>
                  </div>
                  <Button type="button" variant="ghost" size="icon" aria-label="Remove screenshot" onClick={() => pickShot(null)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <Button type="button" variant="secondary" className="w-full sm:w-auto" onClick={() => shotInputRef.current?.click()}>
                  <ImageUp className="mr-2 h-4 w-4" aria-hidden="true" /> Upload screenshot
                </Button>
              )}
            </div>
            <SatisfactionPicker value={satisfaction} onChange={setSatisfaction} />
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" asChild>
                <a href="https://www.speedtest.net/" target="_blank" rel="noopener noreferrer">
                  Start Speedtest <ExternalLink className="ml-2 h-4 w-4" />
                </a>
              </Button>
              <Button onClick={saveManual} disabled={savingManual}>
                {savingManual && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Speedtest result
              </Button>
            </div>
          </div>
        )}

        {!accommodationId && !unsaved && (
          <p className="text-sm text-muted-foreground">
            Choose a residence first so the result can be linked to a building.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
