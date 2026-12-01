import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Camera, Loader2, MapPin, MapPinOff, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { describeDevice, getDeviceId, stampedFileName, stampLines, type StampInput } from "@/lib/photo-stamp";

const MAX_EDGE = 1600;

type Fix = { lat: number; lng: number; accuracy: number };

export type StampedCameraProps = {
  /** Receives the stamped photos (JPEG files named GLP-<photo id>.jpg). */
  onCapture: (files: File[]) => void | Promise<void>;
  /** Allow several photos in one go. */
  multiple?: boolean;
  /** What the photo is for — printed on the stamp, e.g. "Maintenance". */
  context?: string;
  /** Residence the photo belongs to, when known (lets the register show distance from the residence pin). */
  accommodationId?: string | null;
  /** Contractor job link token — lets contractors without a login take stamped photos for that job. */
  jobToken?: string;
  label?: string;
  disabled?: boolean;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
};

/**
 * The only way to add a photo in Grow-Link: a live camera (no gallery) that prints GPS location,
 * date and time, the device identifier and a Photo ID onto the picture and records it in the photo register.
 */
export function StampedCameraButton({
  onCapture, multiple = false, context, accommodationId, jobToken, label, disabled, variant = "outline", size = "sm", className,
}: StampedCameraProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant={variant} size={size} className={className} disabled={disabled} onClick={() => setOpen(true)}>
        <Camera className="mr-1 h-4 w-4" />{label ?? (multiple ? "Take photos" : "Take photo")}
      </Button>
      {open && (
        <CameraDialog
          multiple={multiple} context={context} accommodationId={accommodationId ?? null} jobToken={jobToken}
          onClose={() => setOpen(false)}
          onDone={async (files) => { setOpen(false); if (files.length) await onCapture(files); }}
        />
      )}
    </>
  );
}

function CameraDialog({ multiple, context, accommodationId, jobToken, onClose, onDone }: {
  multiple: boolean; context?: string; accommodationId: string | null; jobToken?: string;
  onClose: () => void; onDone: (files: File[]) => void | Promise<void>;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camError, setCamError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [fix, setFix] = useState<Fix | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shots, setShots] = useState<{ file: File; url: string }[]>([]);
  const [facing, setFacing] = useState<"environment" | "user">("environment");

  // Camera
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setCamError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError("This device has no camera Grow-Link can use. Open Grow-Link on your phone to take photos.");
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((stream) => {
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) {
          v.srcObject = stream;
          v.onloadedmetadata = () => { void v.play(); setReady(true); };
        }
      })
      .catch((e: DOMException) => {
        setCamError(e?.name === "NotAllowedError"
          ? "Camera permission was blocked. Allow camera access for Grow-Link in your browser settings, then try again."
          : "The camera couldn't start. Close other apps using the camera and try again.");
      });
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [facing]);

  // Location
  useEffect(() => {
    if (!navigator.geolocation) { setGpsError("This device can't share its location, so photos can't be stamped."); return; }
    const id = navigator.geolocation.watchPosition(
      (p) => { setFix({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }); setGpsError(null); },
      (e) => setGpsError(e.code === e.PERMISSION_DENIED
        ? "Location is blocked. Every photo must show where it was taken — allow location for Grow-Link and try again."
        : "Still looking for your location… move near a window or outside."),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  useEffect(() => () => shots.forEach((s) => URL.revokeObjectURL(s.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const take = useCallback(async () => {
    const v = videoRef.current;
    if (!v || !fix || !v.videoWidth) return;
    setBusy(true);
    try {
      const scale = Math.min(1, MAX_EDGE / Math.max(v.videoWidth, v.videoHeight));
      const w = Math.round(v.videoWidth * scale);
      const h = Math.round(v.videoHeight * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Couldn't prepare the photo.");
      ctx.drawImage(v, 0, 0, w, h);

      const deviceId = getDeviceId();
      const deviceLabel = describeDevice(navigator.userAgent);
      const common = {
        _latitude: fix.lat, _longitude: fix.lng, _accuracy_m: Math.round(fix.accuracy * 10) / 10,
        _device_id: deviceId, _device_label: deviceLabel, _device_time: new Date().toISOString(),
      };
      const { data, error } = jobToken
        ? await supabase.rpc("register_photo_capture_by_job_link" as never, { ...common, _token: jobToken } as never)
        : await supabase.rpc("register_photo_capture" as never, {
            ...common, _context: context ?? null, _accommodation_id: accommodationId,
          } as never);
      if (error) throw error;
      const row = (Array.isArray(data) ? data[0] : data) as { id: string; captured_at: string } | null;
      if (!row?.id) throw new Error("The photo couldn't be registered. Check your connection and try again.");

      drawStamp(ctx, w, h, {
        captureId: row.id, capturedAt: new Date(row.captured_at), latitude: fix.lat, longitude: fix.lng,
        accuracyM: fix.accuracy, deviceId, deviceLabel, context,
      });
      const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.85));
      if (!blob) throw new Error("Couldn't save the photo.");
      const file = new File([blob], stampedFileName(row.id), { type: "image/jpeg", lastModified: Date.now() });
      if (!multiple) { await onDone([file]); return; }
      setShots((prev) => [...prev, { file, url: URL.createObjectURL(file) }]);
    } catch (e) {
      toast.error((e as Error).message || "Couldn't take the photo.");
    } finally {
      setBusy(false);
    }
  }, [fix, context, accommodationId, jobToken, multiple, onDone]);

  const canShoot = ready && !!fix && !busy && !camError;

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{multiple ? "Take photos" : "Take photo"}</DialogTitle>
          <DialogDescription>
            Photos are taken live and stamped with the location, date, time and this device's identifier.
          </DialogDescription>
        </DialogHeader>

        {camError ? (
          <p className="rounded-md border border-destructive/40 bg-destructive-soft p-3 text-sm text-destructive-soft-foreground">{camError}</p>
        ) : (
          <div className="relative overflow-hidden rounded-md border border-border bg-muted">
            <video ref={videoRef} playsInline muted className="aspect-video w-full object-cover" aria-label="Camera preview" />
            {!ready && (
              <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />Starting camera…
              </div>
            )}
          </div>
        )}

        <div className={`flex items-start gap-2 text-xs ${fix ? "text-success-ink" : gpsError ? "text-destructive" : "text-muted-foreground"}`} role="status">
          {fix ? <MapPin className="mt-0.5 h-4 w-4 shrink-0" /> : gpsError ? <MapPinOff className="mt-0.5 h-4 w-4 shrink-0" /> : <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />}
          <span>
            {fix ? `Location found (±${Math.round(fix.accuracy)} m)` : gpsError ?? "Finding your location…"}
          </span>
        </div>

        {multiple && shots.length > 0 && (
          <div className="grid grid-cols-4 gap-2">
            {shots.map((s, i) => (
              <div key={s.url} className="relative">
                <img src={s.url} alt={`Photo ${i + 1}`} className="h-20 w-full rounded-md border border-border object-cover" />
                <button type="button" aria-label={`Remove photo ${i + 1}`}
                  className="absolute right-1 top-1 rounded-full border border-border bg-background p-0.5"
                  onClick={() => setShots((prev) => { URL.revokeObjectURL(s.url); return prev.filter((x) => x !== s); })}>
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          {!camError && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}>
              <RefreshCw className="mr-1 h-4 w-4" />Switch camera
            </Button>
          )}
          <div className="flex gap-2">
            {multiple && (
              <Button type="button" variant="outline" disabled={busy || shots.length === 0}
                onClick={() => onDone(shots.map((s) => s.file))}>
                Use {shots.length} photo{shots.length === 1 ? "" : "s"}
              </Button>
            )}
            <Button type="button" disabled={!canShoot} onClick={take}>
              {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Camera className="mr-1 h-4 w-4" />}
              Capture
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Prints the stamp in a dark band along the bottom of the photo (pixels, so it survives download and sharing). */
function drawStamp(ctx: CanvasRenderingContext2D, w: number, h: number, s: StampInput) {
  const lines = stampLines(s);
  const font = Math.max(12, Math.round(Math.min(w, h * 1.6) / 48));
  const pad = Math.round(font * 0.6);
  const lineH = Math.round(font * 1.3);
  const bandH = lines.length * lineH + pad * 2;
  ctx.fillStyle = "rgba(15, 23, 42, 0.68)";
  ctx.fillRect(0, h - bandH, w, bandH);
  ctx.textBaseline = "top";
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 2;
  lines.forEach((line, i) => {
    ctx.font = `${i === 0 ? "600 " : ""}${font}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    ctx.fillStyle = i === 0 ? "rgba(143, 203, 155, 1)" : "rgba(255, 255, 255, 0.96)";
    ctx.fillText(line, pad, h - bandH + pad + i * lineH, w - pad * 2);
  });
  ctx.shadowBlur = 0;
}
