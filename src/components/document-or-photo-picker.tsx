import { forwardRef, useRef } from "react";
import { Button } from "@/components/ui/button";
import { FileText, X } from "lucide-react";
import { toast } from "sonner";
import { StampedCameraButton } from "@/components/stamped-camera";
import { DOCUMENT_ACCEPT, GALLERY_PHOTO_REFUSED, isImageFile, photoTitle } from "@/lib/photo-stamp";

/**
 * Pick a document (PDF / Word / Excel) or take a stamped photo with the in-app camera.
 * Gallery photos are refused — every photo must carry the location, date, time and device stamp.
 */
export const DocumentOrPhotoPicker = forwardRef<HTMLInputElement, {
  onPick: (file: File | null) => void;
  file?: File | null;
  context: string;
  accommodationId?: string | null;
  accept?: string;
  disabled?: boolean;
  id?: string;
  documentLabel?: string;
}>(function DocumentOrPhotoPicker({ onPick, file, context, accommodationId, accept = DOCUMENT_ACCEPT, disabled, id, documentLabel = "Choose document" }, ref) {
  const inner = useRef<HTMLInputElement | null>(null);
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => inner.current?.click()}>
          <FileText className="mr-1 h-4 w-4" />{documentLabel}
        </Button>
        <StampedCameraButton context={context} accommodationId={accommodationId} disabled={disabled}
          onCapture={(f) => onPick(f[0] ?? null)} />
        <input
          id={id}
          ref={(el) => { inner.current = el; if (typeof ref === "function") ref(el); else if (ref) ref.current = el; }}
          type="file" className="hidden" accept={accept} disabled={disabled}
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            e.target.value = "";
            if (f && isImageFile(f)) { toast.error(GALLERY_PHOTO_REFUSED); return; }
            onPick(f);
          }}
        />
      </div>
      {file ? (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <span className="truncate">{photoTitle(file.name)}</span>
          <button type="button" aria-label="Remove file" className="rounded p-0.5 hover:text-destructive" onClick={() => onPick(null)}>
            <X className="h-3 w-3" />
          </button>
        </p>
      ) : (
        <p className="text-[11px] text-muted-foreground">Photos are taken live and stamped with location, date, time and device.</p>
      )}
    </div>
  );
});
