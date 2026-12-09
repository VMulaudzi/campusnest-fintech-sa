import { useEffect, useRef, useState } from "react";
import type { ResidencePin } from "@/lib/residence-map.functions";

type MapPoint = { lat: number; lng: number };
type MapBounds = {
  extend: (point: MapPoint) => void;
  getCenter: () => MapPoint;
};
type MapInstance = {
  setCenter: (point: MapPoint) => void;
  setZoom: (zoom: number) => void;
  fitBounds: (bounds: MapBounds, padding?: number) => void;
};
type MapMarker = {
  setMap: (map: MapInstance | null) => void;
  addListener: (event: string, handler: () => void) => void;
};
type GoogleMapsApi = {
  maps: {
    Map: new (
      container: HTMLElement,
      options: {
        center: MapPoint;
        zoom: number;
        clickableIcons: boolean;
        mapTypeControl: boolean;
        streetViewControl: boolean;
        styles: { featureType: string; stylers: { visibility: string }[] }[];
      },
    ) => MapInstance;
    InfoWindow: new () => {
      setContent: (content: string) => void;
      open: (options: { anchor: MapMarker; map: MapInstance }) => void;
    };
    LatLngBounds: new () => MapBounds;
    Marker: new (options: {
      position: MapPoint;
      map: MapInstance;
      title: string;
      icon: {
        path: string | number;
        scale: number;
        fillColor: string;
        fillOpacity: number;
        strokeColor: string;
        strokeWeight: number;
      };
    }) => MapMarker;
    SymbolPath: { CIRCLE: string | number };
  };
};

declare global {
  interface Window {
    google?: GoogleMapsApi;
    __growlinkMapReady?: () => void;
  }
}

const PIN_COLOUR: Record<string, string> = {
  good: "#16a34a",
  fair: "#d97706",
  poor: "#dc2626",
  unknown: "#64748b",
};

let loader: Promise<void> | null = null;

function loadMaps(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.google?.maps?.Map) return Promise.resolve();
  if (loader) return loader;

  const key = import.meta.env["VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY"];
  const channel = import.meta.env["VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID"];
  if (!key) return Promise.reject(new Error("The map key is not configured yet."));

  loader = new Promise<void>((resolve, reject) => {
    window.__growlinkMapReady = () => resolve();
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${key}&loading=async&callback=__growlinkMapReady${
      channel ? `&channel=${channel}` : ""
    }`;
    script.async = true;
    script.onerror = () => reject(new Error("The map could not be loaded."));
    document.head.appendChild(script);
  });
  return loader;
}

const money = (v: number) =>
  new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency: "ZAR",
    maximumFractionDigits: 0,
  }).format(v);

function infoHtml(p: ResidencePin) {
  const rating =
    p.internet.rating === "good"
      ? "Fast"
      : p.internet.rating === "fair"
        ? "Average"
        : p.internet.rating === "poor"
          ? "Poor"
          : "No tests yet";
  const esc = (s: string) =>
    s.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c] ?? c);
  return `
    <div style="font-family:system-ui;max-width:260px;line-height:1.45">
      <strong>${esc(p.name)}</strong>
      ${p.address ? `<div style="color:#64748b;font-size:12px">${esc(p.address)}</div>` : ""}
      <div style="margin-top:8px;font-size:13px">
        <div>Occupancy: ${p.occupancy.occupied}/${p.occupancy.beds} beds${
          p.occupancy.ratePct == null ? "" : ` (${p.occupancy.ratePct}%)`
        }</div>
        <div>Maintenance: ${p.maintenance.open} open, ${p.maintenance.urgent} urgent</div>
        <div>Internet: ${rating}${
          p.internet.medianDownload == null
            ? ""
            : ` · ${p.internet.medianDownload.toFixed(1)} Mbps down`
        }${p.internet.medianUpload == null ? "" : ` / ${p.internet.medianUpload.toFixed(1)} up`}</div>
        <div>Student releases: ${p.payments.releases} · ${money(p.payments.amount)}</div>
      </div>
    </div>`;
}

export function ResidenceGoogleMap({
  residences,
  onSelect,
}: {
  residences: ResidencePin[];
  onSelect?: (id: string) => void;
}) {
  const container = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapInstance | null>(null);
  const markersRef = useRef<MapMarker[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadMaps()
      .then(() => {
        if (cancelled || !container.current) return;
        const maps = window.google?.maps;
        if (!maps) throw new Error("The map could not be loaded.");
        mapRef.current = new maps.Map(container.current, {
          center: { lat: -28.8, lng: 24.7 },
          zoom: 5,
          clickableIcons: false,
          mapTypeControl: false,
          streetViewControl: false,
          styles: [{ featureType: "poi", stylers: [{ visibility: "off" }] }],
        });
        setReady(true);
      })
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : "The map could not be loaded."),
      );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const map = mapRef.current;
    const g = window.google;
    if (!g) {
      setError("The map could not be loaded.");
      return;
    }
    for (const m of markersRef.current) m.setMap(null);
    markersRef.current = [];

    const info = new g.maps.InfoWindow();
    const bounds = new g.maps.LatLngBounds();
    let placed = 0;

    for (const p of residences) {
      if (p.latitude == null || p.longitude == null) continue;
      const position = { lat: p.latitude, lng: p.longitude };
      const marker = new g.maps.Marker({
        position,
        map,
        title: p.name,
        icon: {
          path: g.maps.SymbolPath.CIRCLE,
          scale: 9,
          fillColor: PIN_COLOUR[p.internet.rating] ?? PIN_COLOUR["unknown"],
          fillOpacity: 0.95,
          strokeColor: "#ffffff",
          strokeWeight: 2,
        },
      });
      marker.addListener("click", () => {
        info.setContent(infoHtml(p));
        info.open({ anchor: marker, map });
        onSelect?.(p.id);
      });
      markersRef.current.push(marker);
      bounds.extend(position);
      placed += 1;
    }

    if (placed === 1) {
      map.setCenter(bounds.getCenter());
      map.setZoom(15);
    } else if (placed > 1) {
      map.fitBounds(bounds, 60);
    }
  }, [ready, residences, onSelect]);

  if (error) {
    return (
      <div className="flex h-[420px] items-center justify-center rounded-lg border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
        {error}
      </div>
    );
  }

  return (
    <div className="relative">
      <div
        ref={container}
        className="h-[420px] w-full rounded-lg border"
        role="application"
        aria-label="Map of residences"
      />
      {!ready && (
        <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-background/60 text-sm text-muted-foreground">
          Loading the map…
        </div>
      )}
    </div>
  );
}
