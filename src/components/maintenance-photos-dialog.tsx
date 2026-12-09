import { StampedCameraButton } from "@/components/stamped-camera";
import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/image-compress";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Trash2, Upload } from "lucide-react";

/**
 * View and add evidence photos on a maintenance request.
 * Used by admins and accommodation providers on their own residences.
 */
export function MaintenancePhotosDialog({
  requestId,
  requestTitle,
  trigger,
  canEdit = true,
}: {
  requestId: string;
  requestTitle: string;
  trigger: ReactNode;
  canEdit?: boolean;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const photos = useQuery({
    enabled: open,
    queryKey: ["maintenance-photos", requestId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("maintenance_requests")
        .select("photo_paths")
        .eq("id", requestId)
        .maybeSingle();
      if (error) throw error;
      const paths = (data?.photo_paths ?? []) as string[];
      const out: Array<{ path: string; url: string }> = [];
      for (const p of paths) {
        const { data: signed } = await supabase.storage
          .from("maintenance-photos")
          .createSignedUrl(p, 3600);
        if (signed?.signedUrl) out.push({ path: p, url: signed.signedUrl });
      }
      return { paths, items: out };
    },
  });

  const savePaths = async (paths: string[]) => {
    const { error } = await supabase
      .from("maintenance_requests")
      .update({ photo_paths: paths })
      .eq("id", requestId);
    if (error) throw error;
    qc.invalidateQueries({ queryKey: ["maintenance-photos", requestId] });
    qc.invalidateQueries({ queryKey: ["table", "maintenance_requests"] });
  };

  const upload = async (files: File[] | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const added: string[] = [];
      for (const f of Array.from(files)) {
        const compressed = await compressImage(f);
        const ext = compressed.type === "image/webp" ? "webp" : "jpg";
        const path = `${requestId}/${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage
          .from("maintenance-photos")
          .upload(path, compressed, { contentType: compressed.type, upsert: false });
        if (error) throw error;
        added.push(path);
      }
      await savePaths([...(photos.data?.paths ?? []), ...added]);
      toast.success(`${added.length} photo${added.length === 1 ? "" : "s"} added`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (path: string) => {
    setBusy(true);
    try {
      await savePaths((photos.data?.paths ?? []).filter((p) => p !== path));
      await supabase.storage.from("maintenance-photos").remove([path]);
      toast.success("Photo removed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not remove photo");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Photos — {requestTitle}</DialogTitle>
          <DialogDescription>Evidence attached to this maintenance request.</DialogDescription>
        </DialogHeader>

        {photos.isLoading ? (
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="aspect-square w-full" />
            ))}
          </div>
        ) : photos.data?.items.length ? (
          <div className="grid grid-cols-3 gap-2">
            {photos.data.items.map((p) => (
              <div key={p.path} className="relative group">
                <a href={p.url} target="_blank" rel="noreferrer">
                  <img
                    src={p.url}
                    alt="Maintenance evidence"
                    className="aspect-square w-full rounded border object-cover"
                  />
                </a>
                {canEdit ? (
                  <Button
                    variant="destructive"
                    size="icon"
                    disabled={busy}
                    className="absolute right-1 top-1 h-7 w-7 opacity-90"
                    onClick={() => remove(p.path)}
                    title="Remove photo"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No photos attached yet.</p>
        )}

        {canEdit ? (
          <div className="space-y-2 pt-2">
            <Label className="flex items-center gap-2">
              <Upload className="h-4 w-4" /> Add photos
            </Label>
            <StampedCameraButton
              multiple
              disabled={busy}
              context="Maintenance"
              onCapture={(f) => upload(f)}
            />
            <p className="text-xs text-muted-foreground">
              Photos are taken live and stamped with location, date, time and device.
            </p>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
