import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Camera, Loader2, MapPin, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCoords, formatStampTime, shortPhotoId } from "@/lib/photo-stamp";

export const Route = createFileRoute("/admin/photo-check")({
  head: () => ({
    meta: [
      { title: "Check a Photo ID — location, time and device | Grow-Link" },
      { name: "description", content: "Type the Photo ID printed on any Grow-Link photo to see where, when and on which device it was taken." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Check a Photo ID — Grow-Link" },
      { property: "og:description", content: "Confirm a photo's on-site location, date, time and device from its printed Photo ID." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireModule module="dashboard">
      <PhotoCheckPage />
    </RequireModule>
  ),
});

type Result = {
  id: string; captured_at: string; latitude: number | null; longitude: number | null; accuracy_m: number | null;
  device_id: string | null; device_label: string | null; context: string | null; accommodation_name: string | null;
  distance_from_residence_m: number | null;
};

function PhotoCheckPage() {
  const [code, setCode] = useState("");
  const check = useMutation({
    mutationFn: async (c: string) => {
      const { data, error } = await supabase.rpc("verify_photo_capture_code" as never, { _code: c } as never);
      if (error) throw error;
      return (data ?? []) as unknown as Result[];
    },
  });
  const rows = check.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title="Check a Photo ID" description="Every photo taken in Grow-Link has a Photo ID printed at the bottom. Type it here to confirm where, when and on which device it was taken." />
      <Card>
        <CardContent className="pt-6">
          <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (code.trim()) check.mutate(code.trim()); }}>
            <div className="space-y-1.5">
              <Label htmlFor="photo-code">Photo ID</Label>
              <Input id="photo-code" className="w-64 font-mono uppercase" placeholder="GLP-3F2A9C1E55" value={code} onChange={(e) => setCode(e.target.value)} />
            </div>
            <Button type="submit" disabled={check.isPending || code.trim().length < 10}>
              {check.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
              Check
            </Button>
          </form>
          {check.isError && <p className="mt-3 text-sm text-destructive">{check.error instanceof Error ? check.error.message : "Could not check this Photo ID."}</p>}
          {check.isSuccess && rows.length === 0 && (
            <p className="mt-3 text-sm text-destructive">No photo with this ID was taken in Grow-Link. Treat the photo as unverified.</p>
          )}
        </CardContent>
      </Card>
      {rows.map((r) => (
        <Card key={r.id}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base"><Camera className="h-4 w-4" /> {shortPhotoId(r.id)}</CardTitle>
            <CardDescription>{r.context ?? "Photo"}{r.accommodation_name ? ` · ${r.accommodation_name}` : ""}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
            <div><p className="text-xs text-muted-foreground">Taken (server time)</p><p>{formatStampTime(new Date(r.captured_at))}</p></div>
            <div>
              <p className="text-xs text-muted-foreground">Location</p>
              {r.latitude != null && r.longitude != null ? (
                <a className="inline-flex items-center gap-1 underline" target="_blank" rel="noreferrer"
                  href={`https://www.google.com/maps?q=${r.latitude},${r.longitude}`}>
                  <MapPin className="h-3.5 w-3.5" />{formatCoords(Number(r.latitude), Number(r.longitude))}{r.accuracy_m != null ? ` ±${Math.round(Number(r.accuracy_m))} m` : ""}
                </a>
              ) : <p>Not recorded</p>}
            </div>
            <div><p className="text-xs text-muted-foreground">Device</p><p className="font-mono">{r.device_id ?? "—"}</p><p className="text-xs text-muted-foreground">{r.device_label}</p></div>
            {r.distance_from_residence_m != null && (
              <div>
                <p className="text-xs text-muted-foreground">Distance from residence pin</p>
                <Badge variant={Number(r.distance_from_residence_m) <= 250 ? "default" : "destructive"}>
                  {Math.round(Number(r.distance_from_residence_m))} m
                </Badge>
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
