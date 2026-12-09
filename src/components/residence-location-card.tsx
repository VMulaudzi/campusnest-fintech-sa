import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Crosshair, Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import {
  formatCoords,
  formatStampTime,
  getDeviceId,
  MAX_RESIDENCE_PIN_ACCURACY_M,
  residencePinAccepted,
} from "@/lib/photo-stamp";

type Loc = {
  id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  location_source: string | null;
  location_captured_at: string | null;
  location_accuracy_m: number | null;
  location_device_id: string | null;
};

export const residenceLocationKey = (id: string) => ["residence-location", id];

/** Fetch whether a residence has a GPS location taken on site. */
export async function fetchResidenceLocation(id: string): Promise<Loc | null> {
  const { data } = await supabase
    .from("accommodations")
    .select(
      "id, name, latitude, longitude, location_source, location_captured_at, location_accuracy_m, location_device_id",
    )
    .eq("id", id)
    .maybeSingle();
  return (data as Loc | null) ?? null;
}

/**
 * Shows the residence's on-site GPS pin and lets the owner, university staff or Grow-Link
 * capture it while standing at the residence.
 */
export function ResidenceLocationCard({
  accommodationId,
  compact = false,
}: {
  accommodationId: string;
  compact?: boolean;
}) {
  const qc = useQueryClient();
  const [reading, setReading] = useState<{ accuracy: number } | null>(null);
  const q = useQuery({
    queryKey: residenceLocationKey(accommodationId),
    queryFn: () => fetchResidenceLocation(accommodationId),
  });

  const capture = useMutation({
    mutationFn: async () => {
      if (!navigator.geolocation)
        throw new Error("This device can't share its location. Use your phone at the residence.");
      const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(
          resolve,
          (e) =>
            reject(
              new Error(
                e.code === e.PERMISSION_DENIED
                  ? "Location is blocked. Allow location for Grow-Link in your browser settings and try again."
                  : "Couldn't get a GPS reading. Stand outside at the residence and try again.",
              ),
            ),
          { enableHighAccuracy: true, timeout: 30_000, maximumAge: 0 },
        ),
      );
      setReading({ accuracy: pos.coords.accuracy });
      if (!residencePinAccepted(pos.coords.accuracy)) {
        throw new Error(
          `GPS signal too weak (±${Math.round(pos.coords.accuracy)} m — needs ${MAX_RESIDENCE_PIN_ACCURACY_M} m or better). Stand outside at the residence gate and try again.`,
        );
      }
      const { error } = await supabase.rpc(
        "capture_accommodation_location" as never,
        {
          _accommodation_id: accommodationId,
          _latitude: pos.coords.latitude,
          _longitude: pos.coords.longitude,
          _accuracy_m: pos.coords.accuracy,
          _device_id: getDeviceId(),
        } as never,
      );
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: residenceLocationKey(accommodationId) });
      qc.invalidateQueries({ queryKey: ["residence-map"] });
      toast.success("Residence location saved from GPS on site");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const loc = q.data;
  const onSite =
    loc?.location_source === "gps_on_site" && loc.latitude !== null && loc.longitude !== null;

  return (
    <Card
      className={`shadow-soft ${compact ? "p-3" : "p-4"} ${onSite ? "" : "border-warning-soft"}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <MapPin
            className={`mt-0.5 h-4 w-4 shrink-0 ${onSite ? "text-success-ink" : "text-warning"}`}
          />
          <div className="min-w-0">
            <div className="text-sm font-semibold">
              Residence location{" "}
              {onSite ? (
                <Badge
                  variant="outline"
                  className="ml-1 border-success-ink text-[10px] text-success-ink"
                >
                  GPS on site
                </Badge>
              ) : (
                <Badge variant="outline" className="ml-1 border-warning text-[10px] text-warning">
                  Not taken on site
                </Badge>
              )}
            </div>
            {onSite ? (
              <p className="text-xs text-muted-foreground">
                {formatCoords(Number(loc!.latitude), Number(loc!.longitude))}
                {loc!.location_accuracy_m !== null &&
                  ` (±${Math.round(Number(loc!.location_accuracy_m))} m)`}
                {loc!.location_captured_at &&
                  ` · ${formatStampTime(new Date(loc!.location_captured_at))}`}
                {loc!.location_device_id && ` · Device ${loc!.location_device_id}`}
                {" · "}
                <a
                  className="underline"
                  target="_blank"
                  rel="noreferrer"
                  href={`https://www.google.com/maps?q=${loc!.latitude},${loc!.longitude}`}
                >
                  Open map
                </a>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Every residence must be located by GPS on site. Stand at the residence gate with
                your phone and tap Capture location.
                {loc?.latitude !== null &&
                  loc?.latitude !== undefined &&
                  " The current map pin is only an estimate from the address."}
              </p>
            )}
            {reading && capture.isError && (
              <p className="mt-1 text-xs text-destructive">
                Last reading ±{Math.round(reading.accuracy)} m.
              </p>
            )}
          </div>
        </div>
        <Button
          size="sm"
          variant={onSite ? "outline" : "default"}
          onClick={() => capture.mutate()}
          disabled={capture.isPending || q.isLoading}
        >
          {capture.isPending ? (
            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
          ) : (
            <Crosshair className="mr-1 h-4 w-4" />
          )}
          {onSite ? "Re-capture location" : "Capture location"}
        </Button>
      </div>
    </Card>
  );
}
