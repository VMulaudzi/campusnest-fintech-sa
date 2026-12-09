import { StampedCameraButton } from "@/components/stamped-camera";
import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/image-compress";
import { SpeedTestRunner } from "@/components/speed-test-runner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const CATEGORIES = [
  "electrical",
  "plumbing",
  "hot_water",
  "cleaning",
  "waste",
  "doors_windows",
  "appliances",
  "carpentry",
  "security",
  "ict",
  "other",
] as const;

const ICT_SUBS = [
  { value: "internet", label: "Internet / WiFi" },
  { value: "cctv", label: "CCTV" },
  { value: "access_control", label: "Access control" },
  { value: "electric_fence", label: "Electric fence" },
  { value: "dstv", label: "DSTV" },
  { value: "other", label: "Other" },
];

const PRIORITIES = ["low", "medium", "high", "urgent"] as const;

const label = (s: string) => s.replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase());

/** Log a maintenance request for one of the provider's own buildings. */
export function ProviderMaintenanceRequestDialog({
  buildings,
  defaultAccommodationId,
  trigger,
}: {
  buildings: { id: string; name: string }[];
  defaultAccommodationId?: string;
  trigger?: ReactNode;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [accId, setAccId] = useState(defaultAccommodationId ?? buildings[0]?.id ?? "");
  const [areaType, setAreaType] = useState<"room" | "common_area">("room");
  const [roomId, setRoomId] = useState("");
  const [commonArea, setCommonArea] = useState("");
  const [category, setCategory] = useState<string>("other");
  const [priority, setPriority] = useState<string>("medium");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [reporterName, setReporterName] = useState("");
  const [reporterContact, setReporterContact] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [ictSub, setIctSub] = useState("");
  const [apPhoto, setApPhoto] = useState<File | null>(null);
  const isInternet = category === "ict" && ictSub === "internet";

  const testsQ = useQuery({
    enabled: open && isInternet && !!accId,
    queryKey: ["provider-ict-speedtests", accId],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return [];
      const since = new Date(Date.now() - 2 * 3600_000).toISOString();
      const { data, error } = await supabase
        .from("internet_speed_tests")
        .select("id, download_mbps, created_at")
        .eq("accommodation_id", accId)
        .eq("tested_by", u.user.id)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(1);
      if (error) throw error;
      return data ?? [];
    },
  });
  const latestTest = testsQ.data?.[0] ?? null;

  const roomsQ = useQuery({
    enabled: open && !!accId,
    queryKey: ["provider-maintenance-rooms", accId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rooms")
        .select("id, room_number")
        .eq("accommodation_id", accId)
        .order("room_number");
      if (error) throw error;
      return data ?? [];
    },
  });

  const reset = () => {
    setAreaType("room");
    setRoomId("");
    setCommonArea("");
    setCategory("other");
    setPriority("medium");
    setTitle("");
    setDescription("");
    setFiles([]);
    setIctSub("");
    setApPhoto(null);
  };

  const submit = useMutation({
    mutationFn: async () => {
      if (!accId) throw new Error("Pick a building");
      if (!title.trim()) throw new Error("Add a short title for the issue");
      if (!reporterName.trim()) throw new Error("Add the reporter's name");
      if (category === "ict" && !ictSub) throw new Error("Choose the ICT issue");
      let apPath: string | null = null;
      if (isInternet) {
        if (!latestTest) throw new Error("Run a speed test first");
        if (!apPhoto) throw new Error("Add a photo of the affected access point");
        const { data: me } = await supabase.auth.getUser();
        const compressed = await compressImage(apPhoto);
        const ext = compressed.type === "image/webp" ? "webp" : "jpg";
        apPath = `reporter/${me.user?.id ?? "anon"}/ap-${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage
          .from("maintenance-photos")
          .upload(apPath, compressed, { contentType: compressed.type, upsert: false });
        if (up.error) throw new Error(`Access point photo upload failed: ${up.error.message}`);
      }

      const { data: inserted, error } = await supabase
        .from("maintenance_requests")
        .insert({
          accommodation_id: accId,
          room_id: areaType === "room" ? roomId || null : null,
          common_area: areaType === "common_area" ? commonArea || null : null,
          area_type: areaType,
          category,
          priority,
          status: "open",
          title: title.trim(),
          description: description.trim() || null,
          reporter_role: "staff",
          reporter_name: reporterName.trim(),
          reporter_contact: reporterContact.trim() || null,
          ict_subcategory: category === "ict" ? ictSub || null : null,
          speed_test_id: isInternet ? (latestTest?.id ?? null) : null,
          ap_photo_path: apPath,
          photo_paths: apPath ? [apPath] : [],
        } as never)
        .select("id")
        .single();
      if (error) throw error;

      const requestId = (inserted as { id: string }).id;

      if (files.length) {
        const paths: string[] = [];
        for (const f of files) {
          const compressed = await compressImage(f);
          const ext = compressed.type === "image/webp" ? "webp" : "jpg";
          const path = `${requestId}/${crypto.randomUUID()}.${ext}`;
          const up = await supabase.storage
            .from("maintenance-photos")
            .upload(path, compressed, { contentType: compressed.type, upsert: false });
          if (up.error) {
            toast.error(`Photo upload failed: ${up.error.message}`);
            continue;
          }
          paths.push(path);
        }
        if (paths.length) {
          const { error: upErr } = await supabase
            .from("maintenance_requests")
            .update({ photo_paths: apPath ? [apPath, ...paths] : paths })
            .eq("id", requestId);
          if (upErr) toast.error(upErr.message);
        }
      }
      return requestId;
    },
    onSuccess: () => {
      toast.success("Maintenance request logged");
      qc.invalidateQueries({ queryKey: ["provider-dashboard", "maintenance"] });
      qc.invalidateQueries({ queryKey: ["table", "maintenance_requests"] });
      reset();
      setOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <Plus className="mr-1 h-4 w-4" /> Log maintenance request
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Log a maintenance request</DialogTitle>
          <DialogDescription>
            Report an issue for one of your buildings, attach photos and track it from the
            maintenance table.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label className="text-xs">Building</Label>
            <select
              className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
              value={accId}
              onChange={(e) => {
                setAccId(e.target.value);
                setRoomId("");
              }}
            >
              {buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label className="text-xs">Area</Label>
            <select
              className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
              value={areaType}
              onChange={(e) => setAreaType(e.target.value as "room" | "common_area")}
            >
              <option value="room">Room</option>
              <option value="common_area">Common area</option>
            </select>
          </div>

          {areaType === "room" ? (
            <div>
              <Label className="text-xs">Room</Label>
              <select
                className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
              >
                <option value="">Not room specific</option>
                {(roomsQ.data ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.room_number}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <Label className="text-xs">Common area</Label>
              <Input
                value={commonArea}
                onChange={(e) => setCommonArea(e.target.value)}
                placeholder="e.g. Kitchen, Laundry, Corridor 2"
                maxLength={120}
              />
            </div>
          )}

          <div>
            <Label className="text-xs">Category</Label>
            <select
              className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {label(c)}
                </option>
              ))}
            </select>
          </div>

          {category === "ict" ? (
            <div>
              <Label className="text-xs">ICT issue</Label>
              <select
                className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
                value={ictSub}
                onChange={(e) => setIctSub(e.target.value)}
              >
                <option value="">Choose…</option>
                {ICT_SUBS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div>
            <Label className="text-xs">Priority</Label>
            <select
              className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {label(p)}
                </option>
              ))}
            </select>
          </div>

          {isInternet ? (
            <div className="space-y-3 rounded-md border p-3 sm:col-span-2">
              <div>
                <Label className="text-xs">1. Run a speed test</Label>
                <p className="text-xs text-muted-foreground">
                  Run it where the problem is. Your latest test is attached to this report.
                </p>
              </div>
              {accId ? (
                <SpeedTestRunner
                  accommodationId={accId}
                  roomId={areaType === "room" ? roomId || null : null}
                  buildingLabel={buildings.find((b) => b.id === accId)?.name ?? "Residence"}
                  testerRole="provider"
                  onSaved={() => void testsQ.refetch()}
                />
              ) : (
                <p className="text-xs text-destructive">Choose a building first.</p>
              )}
              {latestTest ? (
                <p className="text-xs text-success-ink">
                  Attached: {latestTest.download_mbps} Mbps down ·{" "}
                  {new Date(latestTest.created_at).toLocaleString("en-ZA", {
                    timeZone: "Africa/Johannesburg",
                  })}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No speed test in the last 2 hours yet.
                </p>
              )}
              <div>
                <Label className="text-xs">2. Photo of the affected access point (AP)</Label>
                <div className="mt-1">
                  <StampedCameraButton
                    context="Wi-Fi access point"
                    accommodationId={accId || null}
                    label={apPhoto ? "Retake photo" : "Take photo"}
                    onCapture={(f) => setApPhoto(f[0] ?? null)}
                  />
                </div>
                {apPhoto ? (
                  <img
                    src={URL.createObjectURL(apPhoto)}
                    alt="Access point"
                    className="mt-2 h-20 w-20 rounded border object-cover"
                  />
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="sm:col-span-2">
            <Label className="text-xs">Issue title</Label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={150}
              placeholder="e.g. Geyser leaking in room 12A"
            />
          </div>

          <div className="sm:col-span-2">
            <Label className="text-xs">Description</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={2000}
              rows={4}
              placeholder="What is wrong, when it started, access instructions…"
            />
          </div>

          <div>
            <Label className="text-xs">Reported by</Label>
            <Input
              value={reporterName}
              onChange={(e) => setReporterName(e.target.value)}
              maxLength={120}
              placeholder="Full name"
            />
          </div>

          <div>
            <Label className="text-xs">Contact (email or phone)</Label>
            <Input
              value={reporterContact}
              onChange={(e) => setReporterContact(e.target.value)}
              maxLength={120}
              placeholder="Optional"
            />
          </div>

          <div className="sm:col-span-2">
            <Label className="flex items-center gap-2 text-xs">
              <Upload className="h-3.5 w-3.5" /> Supporting photos
            </Label>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <StampedCameraButton
                multiple
                context="Maintenance"
                accommodationId={accId || null}
                onCapture={(f) => setFiles((prev) => [...prev, ...f].slice(0, 12))}
              />
              {files.length > 0 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setFiles([])}>
                  Clear
                </Button>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {files.length ? `${files.length} photo${files.length === 1 ? "" : "s"} taken · ` : ""}
              Photos are taken live and stamped with location, date, time and device.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button disabled={submit.isPending} onClick={() => submit.mutate()}>
            {submit.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
            Submit request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
