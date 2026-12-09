import { StampedCameraButton } from "@/components/stamped-camera";
import { GALLERY_PHOTO_REFUSED, refuseGalleryPhotos } from "@/lib/photo-stamp";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Eye, FileText, Loader2, Paperclip, Trash2, Upload } from "lucide-react";
import { useDocumentPreview } from "@/components/document-preview-dialog";

export const THRIVE_EVIDENCE_BUCKET = "thrive-evidence";

export const EVIDENCE_DOC_TYPES = [
  { value: "meeting_notes", label: "Meeting notes" },
  { value: "attendance_sheet", label: "Attendance sheet" },
  { value: "referral_outcome", label: "Referral outcome" },
  { value: "academic_record", label: "Academic record" },
  { value: "consent_form", label: "Consent form" },
  { value: "other", label: "Other evidence" },
] as const;

export type StagedEvidence = {
  id: string;
  file: File;
  docType: string;
};

const MAX_BYTES = 15 * 1024 * 1024;

export const evidenceTypeLabel = (v: string) =>
  EVIDENCE_DOC_TYPES.find((t) => t.value === v)?.label ?? "Evidence";

export const formatBytes = (n: number | null | undefined) => {
  if (!n) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
};

const safeName = (name: string) => name.replace(/[^\w.-]+/g, "_").slice(-80);

/**
 * Uploads staged evidence files for a saved follow-up and records them in
 * `thrive_followup_attachments`. Returns how many files were stored.
 */
export async function uploadFollowupEvidence(
  followupId: string,
  alertId: string,
  files: StagedEvidence[],
): Promise<number> {
  if (!files.length) return 0;
  const { data: auth } = await supabase.auth.getUser();
  let stored = 0;
  for (const item of files) {
    const path = `alerts/${alertId}/${followupId}/${crypto.randomUUID()}-${safeName(item.file.name)}`;
    const { error: upErr } = await supabase.storage
      .from(THRIVE_EVIDENCE_BUCKET)
      .upload(path, item.file, { contentType: item.file.type || "application/octet-stream" });
    if (upErr) throw new Error(`Could not upload ${item.file.name}: ${upErr.message}`);
    const { error } = await supabase.from("thrive_followup_attachments").insert({
      followup_id: followupId,
      storage_path: path,
      file_name: item.file.name,
      doc_type: item.docType,
      mime_type: item.file.type || null,
      size_bytes: item.file.size,
      uploaded_by: auth.user?.id ?? null,
    });
    if (error) {
      await supabase.storage.from(THRIVE_EVIDENCE_BUCKET).remove([path]);
      throw new Error(`Could not record ${item.file.name}: ${error.message}`);
    }
    stored += 1;
  }
  return stored;
}

/** File picker used while capturing a new follow-up (files upload after save). */
export function EvidenceStagingField({
  files,
  onChange,
}: {
  files: StagedEvidence[];
  onChange: (next: StagedEvidence[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  const add = (raw: FileList | File[] | null) => {
    if (!raw?.length) return;
    const { allowed: list, refused } = refuseGalleryPhotos(Array.from(raw));
    if (refused) toast.error(GALLERY_PHOTO_REFUSED);
    if (inputRef.current && !list.length) inputRef.current.value = "";
    const next: StagedEvidence[] = [];
    for (const file of Array.from(list)) {
      if (file.size > MAX_BYTES) {
        toast.error(`${file.name} is larger than 15 MB.`);
        continue;
      }
      next.push({ id: crypto.randomUUID(), file, docType: "meeting_notes" });
    }
    if (next.length) onChange([...files, ...next]);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className="space-y-2">
      <Label htmlFor="fu-evidence-files">Attach evidence (optional)</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          ref={inputRef}
          id="fu-evidence-files"
          type="file"
          multiple
          className="max-w-xs"
          accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
          onChange={(e) => add(e.target.files)}
        />
        <StampedCameraButton multiple context="Thrive evidence" onCapture={(f) => add(f)} />
      </div>
      <p className="text-xs text-muted-foreground">
        Meeting notes, attendance sheets, referral outcomes and similar records. Up to 15 MB each;
        files are stored privately and only visible to Thrive support staff.
      </p>
      {files.length > 0 ? (
        <ul className="space-y-2">
          {files.map((f) => (
            <li
              key={f.id}
              className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm"
            >
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{f.file.name}</span>
              <span className="text-xs text-muted-foreground">{formatBytes(f.file.size)}</span>
              <Select
                value={f.docType}
                onValueChange={(v) =>
                  onChange(files.map((x) => (x.id === f.id ? { ...x, docType: v } : x)))
                }
              >
                <SelectTrigger
                  className="h-8 w-[180px]"
                  aria-label={`Evidence type for ${f.file.name}`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EVIDENCE_DOC_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${f.file.name}`}
                onClick={() => onChange(files.filter((x) => x.id !== f.id))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

type AttachmentRow = {
  id: string;
  followup_id: string;
  storage_path: string;
  file_name: string;
  doc_type: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
};

export function useFollowupAttachments(followupIds: string[]) {
  return useQuery({
    enabled: followupIds.length > 0,
    queryKey: ["thrive-followup-attachments", followupIds.slice().sort().join(",")],
    queryFn: async (): Promise<AttachmentRow[]> => {
      const { data, error } = await supabase
        .from("thrive_followup_attachments")
        .select(
          "id, followup_id, storage_path, file_name, doc_type, mime_type, size_bytes, created_at",
        )
        .in("followup_id", followupIds)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Attachments already stored against a saved follow-up, with preview and add/remove. */
export function FollowupAttachments({
  followupId,
  alertId,
  attachments,
  canManage = true,
}: {
  followupId: string;
  alertId: string;
  attachments: AttachmentRow[];
  canManage?: boolean;
}) {
  const qc = useQueryClient();
  const { preview, previewDialog } = useDocumentPreview();
  const inputRef = useRef<HTMLInputElement>(null);
  const [docType, setDocType] = useState<string>("meeting_notes");

  const invalidate = () => qc.invalidateQueries({ queryKey: ["thrive-followup-attachments"] });

  const add = useMutation({
    mutationFn: async (raw: FileList | File[]) => {
      const { allowed: list, refused } = refuseGalleryPhotos(Array.from(raw));
      if (refused) toast.error(GALLERY_PHOTO_REFUSED);
      const staged: StagedEvidence[] = list
        .filter((f) => {
          if (f.size > MAX_BYTES) {
            toast.error(`${f.name} is larger than 15 MB.`);
            return false;
          }
          return true;
        })
        .map((file) => ({ id: crypto.randomUUID(), file, docType }));
      return await uploadFollowupEvidence(followupId, alertId, staged);
    },
    onSuccess: (n) => {
      if (n) toast.success(`${n} file(s) attached.`);
      if (inputRef.current) inputRef.current.value = "";
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (row: AttachmentRow) => {
      const { error } = await supabase
        .from("thrive_followup_attachments")
        .delete()
        .eq("id", row.id);
      if (error) throw error;
      await supabase.storage.from(THRIVE_EVIDENCE_BUCKET).remove([row.storage_path]);
    },
    onSuccess: () => {
      toast.success("Attachment removed.");
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mt-2 space-y-2">
      {attachments.length > 0 ? (
        <ul className="space-y-1.5">
          {attachments.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 p-2 text-sm"
            >
              <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{a.file_name}</span>
              <Badge variant="outline" className="text-[11px]">
                {evidenceTypeLabel(a.doc_type)}
              </Badge>
              {a.size_bytes ? (
                <span className="text-xs text-muted-foreground">{formatBytes(a.size_bytes)}</span>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Preview ${a.file_name}`}
                onClick={() =>
                  preview({
                    kind: "storage",
                    bucket: THRIVE_EVIDENCE_BUCKET,
                    path: a.storage_path,
                    filename: a.file_name,
                  })
                }
              >
                <Eye className="h-4 w-4" />
              </Button>
              {canManage ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${a.file_name}`}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(a)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">No evidence attached yet.</p>
      )}

      {canManage ? (
        <div className="flex flex-wrap items-center gap-2">
          <Select value={docType} onValueChange={setDocType}>
            <SelectTrigger className="h-8 w-[180px]" aria-label="Evidence type for new upload">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EVIDENCE_DOC_TYPES.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            aria-label="Add evidence files"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
            onChange={(e) => {
              if (e.target.files?.length) add.mutate(Array.from(e.target.files));
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={add.isPending}
            onClick={() => inputRef.current?.click()}
          >
            {add.isPending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Upload className="h-4 w-4 mr-2" />
            )}
            Add document
          </Button>
          <StampedCameraButton
            multiple
            disabled={add.isPending}
            context="Thrive evidence"
            onCapture={(f) => add.mutate(f)}
          />
        </div>
      ) : null}
      {previewDialog}
    </div>
  );
}
