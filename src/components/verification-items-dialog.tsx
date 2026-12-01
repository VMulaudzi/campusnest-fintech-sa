import { StampedCameraButton } from "@/components/stamped-camera";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Trash2, ListChecks, Plus, Sparkles, X, AlertCircle } from "lucide-react";
import { compressImage } from "@/lib/image-compress";

type Condition = "new" | "good" | "fair" | "poor" | "damaged" | "missing";

const CONDITIONS: { value: Condition; label: string; className: string }[] = [
  { value: "new", label: "New", className: "bg-info-soft text-info" },
  { value: "good", label: "Good", className: "bg-success-soft text-success-ink" },
  { value: "fair", label: "Fair", className: "bg-warning-soft text-warning" },
  { value: "poor", label: "Poor", className: "bg-warning-soft text-warning" },
  { value: "damaged", label: "Damaged", className: "bg-destructive-soft text-destructive-soft-foreground" },
  { value: "missing", label: "Missing", className: "bg-muted text-foreground" },
];

type Item = {
  id: string;
  verification_id: string;
  asset_name: string;
  quantity: number;
  condition: Condition;
  remarks: string | null;
  photos: string[];
  bed_label: string | null;
};

const BUCKET = "verification-photos";

function PhotoThumb({ path, onRemove }: { path: string; onRemove: () => void }) {
  const { data: url } = useQuery({
    queryKey: ["signed-url", path],
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
      if (error) throw error;
      return data.signedUrl;
    },
    staleTime: 55 * 60 * 1000,
  });
  return (
    <div className="relative w-14 h-14 rounded border overflow-hidden group flex-shrink-0">
      {url ? <img src={url} alt="Evidence" className="w-full h-full object-cover" /> : <div className="w-full h-full bg-muted animate-pulse" />}
      <button
        type="button"
        onClick={onRemove}
        className="absolute top-0 right-0 bg-foreground/70 text-background rounded-bl px-1 opacity-0 group-hover:opacity-100 transition"
        aria-label="Remove photo"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

function ItemPhotos({ item, verificationType, onChange }: { item: Item; verificationType: string; onChange: (photos: string[]) => void }) {
  const [uploading, setUploading] = useState(false);
  const photos = item.photos ?? [];
  const missing = photos.length === 0;

  const handleFiles = async (files: File[] | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const uploaded: string[] = [];
      for (const raw of Array.from(files)) {
        if (!raw.type.startsWith("image/")) { toast.error(`${raw.name}: not an image`); continue; }
        if (raw.size > 25 * 1024 * 1024) { toast.error(`${raw.name}: max 25MB`); continue; }
        let file = raw;
        try {
          file = await compressImage(raw, { maxDimension: 1600, quality: 0.8 });
        } catch {
          // fall back to original on failure
        }
        const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
        const path = `${item.verification_id}/${item.id}/${verificationType}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type });
        if (error) { toast.error(error.message); continue; }
        uploaded.push(path);
      }
      if (uploaded.length) onChange([...photos, ...uploaded]);
    } finally { setUploading(false); }
  };

  const removePhoto = async (path: string) => {
    await supabase.storage.from(BUCKET).remove([path]);
    onChange(photos.filter((p) => p !== path));
  };

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1 items-center">
        {photos.map((p) => <PhotoThumb key={p} path={p} onRemove={() => removePhoto(p)} />)}
        <StampedCameraButton
          multiple disabled={uploading} label="Photo" className="h-14"
          context={verificationType === "intake" ? "Room check-in" : "Room check-out"}
          onCapture={(f) => handleFiles(f)}
        />
      </div>
      {missing && (
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <AlertCircle className="h-3 w-3" /> {verificationType === "intake" ? "Before" : "After"} photo optional
        </div>
      )}
    </div>
  );
}

export function VerificationItemsDialog({ verificationId, verificationType }: { verificationId: string; verificationType: string }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();

  const { data: context } = useQuery({
    queryKey: ["verification_context", verificationId],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("asset_verifications")
        .select("id, allocation:allocations(bed_label, room:rooms(room_number, capacity))")
        .eq("id", verificationId)
        .single();
      if (error) throw error;
      return data as unknown as {
        id: string;
        allocation: { bed_label: string | null; room: { room_number: string; capacity: number } | null } | null;
      };
    },
  });
  const room = context?.allocation?.room ?? null;
  const allocBed = context?.allocation?.bed_label ?? null;
  const isShared = (room?.capacity ?? 1) > 1;
  const bedOptions = isShared ? ["A", "B", "C", "D"].slice(0, room!.capacity) : [];

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["verification_items", verificationId],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("asset_verification_items")
        .select("*")
        .eq("verification_id", verificationId)
        .order("asset_name");
      if (error) throw error;
      return (data ?? []).map((r) => ({ ...r, photos: Array.isArray(r.photos) ? (r.photos as string[]) : [] })) as Item[];
    },
  });

  const { data: templates = [] } = useQuery({
    queryKey: ["room_asset_templates_default"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("room_asset_templates")
        .select("item_name,sort_order")
        .eq("is_default", true)
        .order("sort_order");
      if (error) throw error;
      return data as { item_name: string; sort_order: number }[];
    },
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["verification_items", verificationId] });

  const addItem = useMutation({
    mutationFn: async (payload: { asset_name: string; quantity: number; condition: Condition; remarks: string | null; bed_label: string | null }) => {
      const { error } = await supabase.from("asset_verification_items").insert({ verification_id: verificationId, ...payload });
      if (error) throw error;
    },
    onSuccess: () => { invalidate(); toast.success("Item added"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateItem = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Item> }) => {
      const { error } = await supabase.from("asset_verification_items").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteItem = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("asset_verification_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { invalidate(); toast.success("Item removed"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const seedTemplate = useMutation({
    mutationFn: async () => {
      const existing = new Set(items.map((i) => i.asset_name.toLowerCase()));
      const rows = templates
        .filter((t) => !existing.has(t.item_name.toLowerCase()))
        .map((t) => ({ verification_id: verificationId, asset_name: t.item_name, quantity: 1, condition: "good" as Condition }));
      if (rows.length === 0) return 0;
      const { error } = await supabase.from("asset_verification_items").insert(rows);
      if (error) throw error;
      return rows.length;
    },
    onSuccess: (n) => { invalidate(); toast.success(n ? `Added ${n} standard items` : "All standard items already present"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const [newName, setNewName] = useState("");
  const [newQty, setNewQty] = useState(1);
  const [newCondition, setNewCondition] = useState<Condition>("good");
  const [newRemarks, setNewRemarks] = useState("");
  const [newBed, setNewBed] = useState<string>("");

  const submitNew = () => {
    if (!newName.trim()) { toast.error("Asset name required"); return; }
    addItem.mutate(
      {
        asset_name: newName.trim(),
        quantity: newQty,
        condition: newCondition,
        remarks: newRemarks.trim() || null,
        bed_label: isShared ? (newBed || allocBed || null) : null,
      },
      { onSuccess: () => { setNewName(""); setNewQty(1); setNewCondition("good"); setNewRemarks(""); setNewBed(""); } },
    );
  };

  const missingPhotos = items.filter((i) => (i.photos ?? []).length === 0).length;
  const phaseLabel = verificationType === "intake" ? "before" : "after";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm"><ListChecks className="h-4 w-4 mr-1" /> Items ({items.length || "—"})</Button>
      </DialogTrigger>
      <DialogContent className="max-w-5xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {verificationType === "intake" ? "Intake" : "Exit"} checklist items
            {room && (
              <span className="ml-2 text-sm font-normal text-muted-foreground font-mono">
                · Room {room.room_number}{allocBed ? `-${allocBed}` : ""}{isShared ? ` (shared, ${room.capacity} beds)` : ""}
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <p className="text-sm text-muted-foreground">
            Record the condition for each asset. Adding a <strong>{phaseLabel}</strong> photo is optional but recommended — photos are stored as evidence for the intake/exit variance report.
          </p>
          <Button variant="secondary" size="sm" onClick={() => seedTemplate.mutate()} disabled={seedTemplate.isPending || templates.length === 0}>
            <Sparkles className="h-4 w-4 mr-1" /> Load standard list
          </Button>
        </div>

        {items.length > 0 && missingPhotos > 0 && (
          <div className="mb-3 flex items-center gap-2 text-sm text-muted-foreground bg-muted/50 border rounded p-2">
            <AlertCircle className="h-4 w-4" /> {missingPhotos} item{missingPhotos === 1 ? "" : "s"} without {phaseLabel} photos — optional, you can still submit
          </div>
        )}

        {isLoading ? <p className="text-sm text-muted-foreground p-4">Loading…</p> : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Asset</TableHead>
                {isShared && <TableHead className="w-24">Bed</TableHead>}
                <TableHead className="w-16">Qty</TableHead>
                <TableHead className="w-36">Condition</TableHead>
                <TableHead>Remarks</TableHead>
                <TableHead className="w-56">{verificationType === "intake" ? "Before" : "After"} photos</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.length === 0 && (
                <TableRow><TableCell colSpan={isShared ? 7 : 6} className="text-center text-sm text-muted-foreground py-6">No items yet. Load the standard list or add one below.</TableCell></TableRow>
              )}
              {items.map((it) => {
                const cond = CONDITIONS.find((c) => c.value === it.condition)!;
                return (
                  <TableRow key={it.id}>
                    <TableCell className="font-medium align-top">{it.asset_name}</TableCell>
                    {isShared && (
                      <TableCell className="align-top">
                        <Select
                          value={it.bed_label ?? "__shared__"}
                          onValueChange={(v) => updateItem.mutate({ id: it.id, patch: { bed_label: v === "__shared__" ? null : v } })}
                        >
                          <SelectTrigger className="w-24">
                            <SelectValue>
                              {it.bed_label ? <span className="font-mono">Bed {it.bed_label}</span> : <span className="text-muted-foreground text-xs">Shared</span>}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__shared__">Shared (room)</SelectItem>
                            {bedOptions.map((b) => <SelectItem key={b} value={b}>Bed {b}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </TableCell>
                    )}
                    <TableCell className="align-top">
                      <Input type="number" min={1} defaultValue={it.quantity} className="w-16"
                        onBlur={(e) => {
                          const v = parseInt(e.target.value, 10);
                          if (v && v !== it.quantity) updateItem.mutate({ id: it.id, patch: { quantity: v } });
                        }} />
                    </TableCell>
                    <TableCell className="align-top">
                      <Select value={it.condition} onValueChange={(v) => updateItem.mutate({ id: it.id, patch: { condition: v as Condition } })}>
                        <SelectTrigger><SelectValue><Badge className={cond.className}>{cond.label}</Badge></SelectValue></SelectTrigger>
                        <SelectContent>
                          {CONDITIONS.map((c) => (
                            <SelectItem key={c.value} value={c.value}><Badge className={c.className}>{c.label}</Badge></SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell className="align-top">
                      <Input defaultValue={it.remarks ?? ""} placeholder="Notes / damage detail"
                        onBlur={(e) => {
                          const v = e.target.value.trim() || null;
                          if (v !== (it.remarks ?? null)) updateItem.mutate({ id: it.id, patch: { remarks: v } });
                        }} />
                    </TableCell>
                    <TableCell className="align-top">
                      <ItemPhotos item={it} verificationType={verificationType}
                        onChange={(photos) => updateItem.mutate({ id: it.id, patch: { photos: photos as never } })} />
                    </TableCell>
                    <TableCell className="align-top">
                      <Button variant="ghost" size="icon" onClick={() => { if (confirm("Remove item?")) deleteItem.mutate(it.id); }}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}

        <DialogFooter className="flex-col sm:flex-row gap-2 items-stretch sm:items-end pt-4 border-t">
          <div className="flex-1 grid grid-cols-1 sm:grid-cols-[1fr_80px_160px_1fr] gap-2">
            <Input placeholder="Asset name" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <Input type="number" min={1} value={newQty} onChange={(e) => setNewQty(parseInt(e.target.value, 10) || 1)} />
            <Select value={newCondition} onValueChange={(v) => setNewCondition(v as Condition)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {CONDITIONS.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Input placeholder="Remarks (optional)" value={newRemarks} onChange={(e) => setNewRemarks(e.target.value)} />
          </div>
          {isShared && (
            <Select value={newBed || "__shared__"} onValueChange={(v) => setNewBed(v === "__shared__" ? "" : v)}>
              <SelectTrigger className="w-32"><SelectValue placeholder="Bed" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__shared__">Shared</SelectItem>
                {bedOptions.map((b) => <SelectItem key={b} value={b}>Bed {b}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <Button onClick={submitNew} disabled={addItem.isPending}><Plus className="h-4 w-4 mr-1" /> Add</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ConditionBadge({ condition }: { condition: Condition }) {
  const c = CONDITIONS.find((x) => x.value === condition) ?? CONDITIONS[1];
  return <Badge className={c.className}>{c.label}</Badge>;
}
