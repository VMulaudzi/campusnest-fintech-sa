import { StampedCameraButton } from "@/components/stamped-camera";
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/image-compress";
import {
  ACCOMMODATION_PHOTO_BUCKET,
  MAX_ACCOMMODATION_PHOTOS,
  useSignedPhotos,
} from "@/lib/accommodation-photos";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Trash2, Camera } from "lucide-react";
import { toast } from "sonner";

type Props = { accommodationId: string; photos: string[]; onChanged?: () => void };

export function AccommodationPhotosManager({ accommodationId, photos, onChanged }: Props) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const signed = useSignedPhotos(photos, accommodationId);

  const persist = async (next: string[]) => {
    const { data, error } = await supabase
      .from("accommodations")
      .update({ photos: next })
      .eq("id", accommodationId)
      .select("id");
    if (error) throw error;
    // RLS filters non-permitted rows out silently (0 rows, no error). Treat that
    // as a real failure so photos never look saved when they were not.
    if (!data || data.length === 0) {
      throw new Error(
        "You do not have permission to change photos for this building. Ask an admin to link it to your account.",
      );
    }
    await qc.invalidateQueries({ queryKey: ["building-detail", accommodationId] });
    await qc.invalidateQueries({ queryKey: ["residences"] });
    onChanged?.();
  };

  const onPick = async (files: File[] | null) => {
    if (!files?.length) return;
    const room = MAX_ACCOMMODATION_PHOTOS - photos.length;
    if (room <= 0) return toast.error(`You can upload up to ${MAX_ACCOMMODATION_PHOTOS} photos.`);
    const chosen = Array.from(files).slice(0, room);
    setBusy(true);
    try {
      const uploaded: string[] = [];
      for (const file of chosen) {
        const blob = await compressImage(file, { maxDimension: 1600, quality: 0.82 });
        const path = `${accommodationId}/${crypto.randomUUID()}.jpg`;
        const { error } = await supabase.storage
          .from(ACCOMMODATION_PHOTO_BUCKET)
          .upload(path, blob, { contentType: blob.type || "image/jpeg" });
        if (error) throw error;
        uploaded.push(path);
      }
      await persist([...photos, ...uploaded]);
      toast.success(`${uploaded.length} photo${uploaded.length === 1 ? "" : "s"} uploaded.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = async (path: string) => {
    setBusy(true);
    try {
      await supabase.storage.from(ACCOMMODATION_PHOTO_BUCKET).remove([path]);
      await persist(photos.filter((p) => p !== path));
      toast.success("Photo removed.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove photo");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Camera className="h-4 w-4" /> Listing photos
          </CardTitle>
          <CardDescription>
            Up to {MAX_ACCOMMODATION_PHOTOS} photos shown to students browsing accommodation.
          </CardDescription>
        </div>
        <StampedCameraButton
          multiple
          context="Listing photo"
          accommodationId={accommodationId}
          disabled={busy || photos.length >= MAX_ACCOMMODATION_PHOTOS}
          label={busy ? "Uploading…" : "Take photos"}
          onCapture={(f) => {
            void onPick(f);
          }}
        />
      </CardHeader>
      <CardContent>
        {photos.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No photos yet — add {MAX_ACCOMMODATION_PHOTOS} clear photos (exterior, room, bathroom,
            communal area).
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {photos.map((p) => (
              <div key={p} className="group relative overflow-hidden rounded-md border bg-muted">
                {signed.data?.[p] ? (
                  <img
                    src={signed.data[p]}
                    alt="Residence"
                    loading="lazy"
                    className="aspect-[4/3] w-full object-cover"
                  />
                ) : (
                  <div className="flex aspect-[4/3] items-center justify-center">
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  </div>
                )}
                <Button
                  size="icon"
                  variant="destructive"
                  disabled={busy}
                  className="absolute right-1.5 top-1.5 h-7 w-7 opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100"
                  onClick={() => remove(p)}
                  aria-label="Remove photo"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
