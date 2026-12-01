import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Loader2, MapPin, Phone, ShieldAlert, Siren } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import uAlertLogo from "@/assets/u-alert-logo.webp.asset.json";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  ALERT_TYPES, HOLD_TO_SEND_MS, SA_EMERGENCY_NUMBERS, STATUS_LABEL, alertTypeLabel, isActiveAlert, minutesAgo,
  saTime, telHref, type AlertStatus, type AlertType,
} from "@/lib/security-alerts";

export const Route = createFileRoute("/portal/safety")({
  head: () => ({
    meta: [
      { title: "Emergency button — Grow-Link student portal" },
      { name: "description", content: "Hold the emergency button to alert your residence team and Grow-Link staff, and call security or emergency services." },
      { property: "og:title", content: "Emergency button — Grow-Link student portal" },
      { property: "og:description", content: "Hold the emergency button to alert your residence team and Grow-Link staff, and call security or emergency services." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SafetyPage,
});

const db = supabase as any;

type Contact = { accommodation_id: string; residence_name: string; room_number: string | null; security_phone: string | null; contact_phone: string | null };

function getPosition(): Promise<{ lat: number; lng: number; acc: number } | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 6000);
    navigator.geolocation.getCurrentPosition(
      (p) => { clearTimeout(timer); resolve({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }); },
      () => { clearTimeout(timer); resolve(null); },
      { enableHighAccuracy: true, timeout: 5500, maximumAge: 30000 },
    );
  });
}

function SafetyPage() {
  const qc = useQueryClient();
  const contacts = useQuery({
    queryKey: ["my-security-contacts"],
    queryFn: async () => {
      const { data, error } = await db.rpc("my_security_contacts");
      if (error) throw error;
      return (data ?? []) as Contact[];
    },
  });
  const alerts = useQuery({
    queryKey: ["my-security-alerts"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const { data, error } = await db.from("security_alerts").select("*, accommodations(name)")
        .eq("user_id", u.user?.id ?? "").order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      return (data ?? []) as any[];
    },
    refetchInterval: (q) => ((q.state.data as any[] | undefined)?.some((a) => isActiveAlert(a.status)) ? 8000 : false),
  });
  const [type, setType] = useState<AlertType>("security");
  const [message, setMessage] = useState("");
  const [shareLocation, setShareLocation] = useState(true);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const holdStart = useRef<number | null>(null);
  const raf = useRef<number | null>(null);

  const active = (alerts.data ?? []).find((a) => isActiveAlert(a.status as AlertStatus));
  const residence = contacts.data?.[0];
  const placed = (contacts.data ?? []).length > 0;

  const send = async () => {
    setSending(true);
    try {
      const pos = shareLocation ? await getPosition() : null;
      const { error } = await db.rpc("raise_security_alert", {
        _alert_type: type, _message: message || null,
        _latitude: pos?.lat ?? null, _longitude: pos?.lng ?? null, _accuracy_m: pos?.acc ?? null,
        _accommodation_id: residence?.accommodation_id ?? null,
      });
      if (error) throw error;
      toast.success("Alert sent. Your residence team and Grow-Link staff have been told.");
      setMessage("");
      void qc.invalidateQueries({ queryKey: ["my-security-alerts"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send the alert — call 112 now");
    } finally {
      setSending(false);
    }
  };

  const stopHold = () => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    holdStart.current = null;
    setProgress(0);
  };
  const tick = () => {
    if (holdStart.current == null) return;
    const p = Math.min(1, (performance.now() - holdStart.current) / HOLD_TO_SEND_MS);
    setProgress(p);
    if (p >= 1) { stopHold(); void send(); return; }
    raf.current = requestAnimationFrame(tick);
  };
  const startHold = () => {
    if (sending || !placed || holdStart.current != null) return;
    holdStart.current = performance.now();
    raf.current = requestAnimationFrame(tick);
  };
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); }, []);

  const cancel = async (a: any) => {
    const { error } = await db.rpc("cancel_security_alert", { _alert_id: a.id, _note: "I'm safe now" });
    if (error) return toast.error(error.message);
    toast.success("Thanks — we've told your residence team you're safe");
    void qc.invalidateQueries({ queryKey: ["my-security-alerts"] });
  };

  const deg = Math.round(progress * 360);

  return (
    <div className="space-y-4">
      <div>
        <img src={uAlertLogo.url} alt="U-Alert" className="mb-2 h-9 w-auto" />
        <h1 className="flex items-center gap-2 font-serif text-2xl font-semibold"><ShieldAlert className="h-6 w-6 text-destructive" /> Emergency button</h1>
        <p className="text-sm text-muted-foreground">
          In danger? Hold the red button for 2 seconds. Your residence team and Grow-Link staff are alerted at once, with your room and location.
        </p>
      </div>

      {active && (
        <Card className="border-destructive">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base"><Siren className="h-5 w-5 text-destructive" /> {alertTypeLabel(active.alert_type)} alert sent</CardTitle>
            <CardDescription>{saTime(active.created_at)} · {active.accommodations?.name}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Badge variant={active.status === "open" ? "destructive" : "default"}>{STATUS_LABEL[active.status as AlertStatus]}</Badge>
            {active.status === "acknowledged" && (
              <p>{active.acknowledged_by_name ?? "Your residence team"} saw your alert {minutesAgo(active.acknowledged_at)}.</p>
            )}
            {active.latitude != null && <p className="flex items-center gap-1 text-muted-foreground"><MapPin className="h-4 w-4" /> Your location was shared.</p>}
            <Button variant="outline" onClick={() => cancel(active)}><CheckCircle2 className="mr-1 h-4 w-4" /> I'm safe now</Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="space-y-5 pt-6">
          {contacts.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : !placed ? (
            <p className="rounded-md border p-3 text-sm">
              The button works once you're placed in a residence. In an emergency, call <a className="font-semibold underline" href="tel:112">112</a> or <a className="font-semibold underline" href="tel:10111">10111</a>.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              {residence?.residence_name}{residence?.room_number ? ` · Room ${residence.room_number}` : ""}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2">
            {ALERT_TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setType(t.value)}
                aria-pressed={type === t.value}
                className={cn(
                  "rounded-md border p-2 text-left text-sm transition-colors",
                  type === t.value ? "border-destructive bg-destructive/10 font-semibold" : "hover:bg-muted",
                )}
              >
                {t.label}
                <span className="block text-xs font-normal text-muted-foreground">{t.hint}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-col items-center gap-3 py-2">
            <button
              type="button"
              aria-label="Hold for 2 seconds to send an emergency alert"
              disabled={sending || !placed}
              onPointerDown={startHold}
              onPointerUp={stopHold}
              onPointerLeave={stopHold}
              onPointerCancel={stopHold}
              onContextMenu={(e) => e.preventDefault()}
              onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); startHold(); } }}
              onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") stopHold(); }}
              className="relative grid h-48 w-48 touch-none select-none place-items-center rounded-full p-2 disabled:opacity-50"
              style={{ background: `conic-gradient(var(--destructive) ${deg}deg, color-mix(in oklab, var(--destructive) 18%, transparent) ${deg}deg)` }}
            >
              <span className="grid h-full w-full place-items-center rounded-full bg-destructive text-destructive-foreground shadow-lg">
                {sending ? <Loader2 className="h-10 w-10 animate-spin" /> : (
                  <span className="flex flex-col items-center gap-1">
                    <Siren className="h-12 w-12" />
                    <span className="text-lg font-bold tracking-wide">SOS</span>
                    <span className="text-xs">{progress > 0 ? "Keep holding…" : "Hold 2 seconds"}</span>
                  </span>
                )}
              </span>
            </button>
          </div>

          <div className="space-y-2">
            <Label htmlFor="sos-msg">What's happening? (optional)</Label>
            <Textarea id="sos-msg" rows={2} maxLength={500} placeholder="e.g. Someone is trying to get into Block B" value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={shareLocation} onCheckedChange={(v) => setShareLocation(v === true)} />
            Share my location with the alert
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Phone className="h-4 w-4" /> Call for help</CardTitle>
          <CardDescription>Tap a number to call straight away.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2">
          {residence && telHref(residence.security_phone) && (
            <Button asChild variant="destructive"><a href={telHref(residence.security_phone)!}>Residence security · {residence.security_phone}</a></Button>
          )}
          {residence && telHref(residence.contact_phone) && (
            <Button asChild variant="outline"><a href={telHref(residence.contact_phone)!}>Residence office · {residence.contact_phone}</a></Button>
          )}
          {SA_EMERGENCY_NUMBERS.map((n) => (
            <Button key={n.number} asChild variant="outline"><a href={`tel:${n.number}`}>{n.label} · {n.number}</a></Button>
          ))}
        </CardContent>
      </Card>

      {(alerts.data ?? []).length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">My alerts</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {(alerts.data ?? []).map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2 text-sm">
                <span>{alertTypeLabel(a.alert_type)} · {saTime(a.created_at)}</span>
                <Badge variant={isActiveAlert(a.status) ? "destructive" : "secondary"}>{STATUS_LABEL[a.status as AlertStatus]}</Badge>
                {a.resolution_note && <p className="w-full text-xs text-muted-foreground">{a.resolution_note}</p>}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
