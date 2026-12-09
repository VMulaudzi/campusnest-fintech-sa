import { useRef, useState } from "react";
import { StampedCameraButton } from "@/components/stamped-camera";
import { GALLERY_PHOTO_REFUSED, photoTitle, refuseGalleryPhotos } from "@/lib/photo-stamp";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useDocumentPreview } from "@/components/document-preview-dialog";
import { Upload, Loader2, FileText, ImageIcon, X } from "lucide-react";
import { toast } from "sonner";
import {
  EVIDENCE_ACCEPT,
  EVIDENCE_MAX_BYTES,
  evidencePath,
  isAllowedEvidence,
} from "@/lib/accreditation-evidence";

export type EvidenceDoc = {
  id: string;
  title: string;
  storage_path: string | null;
  file_url: string | null;
  mime_type: string | null;
  criterion_id: string | null;
  requirement_id: string | null;
  created_at: string;
};

export function evidenceQueryKey(applicationId: string) {
  return ["accreditation_evidence", applicationId] as const;
}

export async function fetchEvidence(applicationId: string): Promise<EvidenceDoc[]> {
  const { data, error } = await supabase
    .from("accreditation_documents")
    .select(
      "id, title, storage_path, file_url, mime_type, criterion_id, requirement_id, created_at",
    )
    .eq("application_id", applicationId)
    .or("criterion_id.not.is.null,requirement_id.not.is.null")
    .order("created_at");
  if (error) throw error;
  return (data ?? []) as EvidenceDoc[];
}

/**
 * Take a photo with the camera or upload a document/photo as evidence for one item —
 * a scorecard criterion (criterionId) or a checklist requirement (requirementId).
 */
export function CriterionEvidence({
  applicationId,
  criterionId,
  requirementId,
  criterionTitle,
  docs,
  accommodationId,
}: {
  applicationId: string;
  criterionId?: string;
  requirementId?: string;
  criterionTitle: string;
  docs: EvidenceDoc[];
  accommodationId?: string | null;
}) {
  const itemId = criterionId ?? requirementId ?? "item";
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const { preview, previewDialog } = useDocumentPreview();

  const refresh = () => {
    qc.invalidateQueries({ queryKey: evidenceQueryKey(applicationId) });
    qc.invalidateQueries({ queryKey: ["accreditation_docs", applicationId] });
    qc.invalidateQueries({ queryKey: ["accreditation_items", applicationId] });
  };

  const upload = async (list: FileList | File[] | null) => {
    if (!list || list.length === 0) return;
    const { allowed: files, refused } = refuseGalleryPhotos(Array.from(list));
    if (refused) toast.error(GALLERY_PHOTO_REFUSED);
    if (files.length === 0) {
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setBusy(true);
    let ok = 0;
    try {
      const { data: u } = await supabase.auth.getUser();
      for (const file of files) {
        const check = isAllowedEvidence(file);
        if (!check.ok) {
          toast.error(`${file.name || "File"}: ${check.reason}`);
          continue;
        }
        const path = evidencePath(applicationId, itemId, file.name || "photo.jpg", Date.now());
        const up = await supabase.storage
          .from("accreditation-documents")
          .upload(path, file, { contentType: file.type || undefined, upsert: false });
        if (up.error) {
          toast.error(`Upload failed: ${up.error.message}`);
          continue;
        }
        const { error } = await supabase.from("accreditation_documents").insert({
          application_id: applicationId,
          criterion_id: criterionId ?? null,
          requirement_id: requirementId ?? null,
          title: photoTitle(file.name),
          doc_type: criterionTitle,
          storage_path: path,
          file_size_bytes: file.size,
          mime_type: file.type || null,
          uploaded_by: u?.user?.id ?? null,
        });
        if (error) {
          await supabase.storage.from("accreditation-documents").remove([path]);
          toast.error(`Could not save evidence: ${error.message}`);
          continue;
        }
        ok++;
      }
      if (ok > 0) toast.success(ok === 1 ? "Evidence saved" : `${ok} evidence files saved`);
      refresh();
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const remove = useMutation({
    mutationFn: async (d: EvidenceDoc) => {
      if (d.storage_path)
        await supabase.storage.from("accreditation-documents").remove([d.storage_path]);
      const { error } = await supabase.from("accreditation_documents").delete().eq("id", d.id);
      if (error) throw error;
    },
    onSuccess: () => {
      refresh();
      toast.success("Evidence removed");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const open = (d: EvidenceDoc) => {
    if (d.storage_path)
      preview({ kind: "storage", bucket: "accreditation-documents", path: d.storage_path });
    else if (d.file_url) preview({ kind: "url", url: d.file_url });
  };

  return (
    <div className="mt-2 space-y-2">
      {docs.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {docs.map((d) => {
            const Icon = d.mime_type?.startsWith("image/") ? ImageIcon : FileText;
            return (
              <li
                key={d.id}
                className="flex max-w-[14rem] items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs"
              >
                <button
                  type="button"
                  className="flex min-w-0 items-center gap-1 hover:underline"
                  onClick={() => open(d)}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{d.title}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${d.title}`}
                  className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-destructive"
                  onClick={() => {
                    if (confirm("Remove this evidence file?")) remove.mutate(d);
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <StampedCameraButton
          className="h-8"
          disabled={busy}
          multiple
          context="Accreditation evidence"
          accommodationId={accommodationId}
          label="Take photo"
          onCapture={(files) => upload(files)}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          {busy ? (
            <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="mr-1 h-3.5 w-3.5" />
          )}{" "}
          Upload document
        </Button>
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          multiple
          accept={EVIDENCE_ACCEPT}
          aria-label={`Upload evidence for ${criterionTitle}`}
          onChange={(e) => upload(e.target.files)}
        />
      </div>
      <p className="text-[11px] text-muted-foreground">
        Photos: taken live, stamped with location, date, time and device. Documents: PDF or Word, up
        to {EVIDENCE_MAX_BYTES / 1024 / 1024} MB.
      </p>
      {previewDialog}
    </div>
  );
}
