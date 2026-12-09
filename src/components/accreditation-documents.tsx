import { StampedCameraButton } from "@/components/stamped-camera";
import {
  DOCUMENT_ACCEPT,
  GALLERY_PHOTO_REFUSED,
  photoTitle,
  refuseGalleryPhotos,
} from "@/lib/photo-stamp";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useDocumentPreview } from "@/components/document-preview-dialog";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Upload, Trash2, FileText, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useRef, useState } from "react";

type DocRow = {
  id: string;
  title: string;
  doc_type: string | null;
  file_url: string | null;
  storage_path: string | null;
  file_size_bytes: number | null;
  mime_type: string | null;
  expires_on: string | null;
  requirement_id: string | null;
  created_at: string;
};

const DOC_TYPES = [
  "CIPC Registration",
  "Tax Clearance / PIN",
  "Proof of Ownership / Title Deed",
  "Lease Agreement Template",
  "Building Plans",
  "Occupancy Certificate",
  "Zoning Certificate",
  "Electrical CoC",
  "Fire Certificate",
  "Health & Safety Cert",
  "Insurance",
  "Other",
];

const fmtSize = (b: number | null) => {
  if (!b) return "—";
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
};

export function DocumentsUploader({ applicationId }: { applicationId: string }) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [docType, setDocType] = useState<string>("Other");
  const [title, setTitle] = useState<string>("");

  const docsQ = useQuery({
    queryKey: ["accreditation_docs", applicationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_documents")
        .select("*")
        .eq("application_id", applicationId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as DocRow[];
    },
  });

  const del = useMutation({
    mutationFn: async (d: DocRow) => {
      if (d.storage_path) {
        await supabase.storage.from("accreditation-documents").remove([d.storage_path]);
      }
      const { error } = await supabase.from("accreditation_documents").delete().eq("id", d.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["accreditation_docs", applicationId] });
      toast.success("Document deleted");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const { preview, previewDialog } = useDocumentPreview();

  const openFile = (d: DocRow) => {
    if (!d.storage_path) {
      if (d.file_url) preview({ kind: "url", url: d.file_url });
      return;
    }
    preview({ kind: "storage", bucket: "accreditation-documents", path: d.storage_path });
  };

  const handleFiles = async (list: FileList | File[] | null) => {
    if (!list || list.length === 0) return;
    const { allowed: files, refused } = refuseGalleryPhotos(Array.from(list));
    if (refused) toast.error(GALLERY_PHOTO_REFUSED);
    if (files.length === 0) {
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setUploading(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const uid = u?.user?.id ?? null;
      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) {
          toast.error(`${file.name}: max 25MB`);
          continue;
        }
        const safe = file.name.replace(/[^a-zA-Z0-9._-]+/g, "_");
        const path = `${applicationId}/${Date.now()}_${safe}`;
        const up = await supabase.storage
          .from("accreditation-documents")
          .upload(path, file, { contentType: file.type || undefined, upsert: false });
        if (up.error) {
          toast.error(`${file.name}: ${up.error.message}`);
          continue;
        }
        const { error: insErr } = await supabase.from("accreditation_documents").insert({
          application_id: applicationId,
          title: title || photoTitle(file.name),
          doc_type: docType,
          storage_path: path,
          file_size_bytes: file.size,
          mime_type: file.type || null,
          uploaded_by: uid,
        } as never);
        if (insErr) toast.error(insErr.message);
      }
      setTitle("");
      qc.invalidateQueries({ queryKey: ["accreditation_docs", applicationId] });
      toast.success("Upload complete");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  if (docsQ.isLoading) return <Skeleton className="h-64 w-full" />;
  const docs = docsQ.data ?? [];

  return (
    <div className="space-y-4">
      <Card className="p-4 shadow-soft">
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <Label>Document title (optional — defaults to filename)</Label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              placeholder="e.g. Approved building plans 2026"
            />
          </div>
          <div>
            <Label>Document type</Label>
            <select
              className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
            >
              {DOC_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <StampedCameraButton
              size="default"
              disabled={uploading}
              multiple
              context="Accreditation document"
              onCapture={(f) => handleFiles(f)}
            />
            <Button disabled={uploading} onClick={() => inputRef.current?.click()}>
              {uploading ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <Upload className="mr-1 h-4 w-4" />
              )}
              Upload document
            </Button>
            <input
              ref={inputRef}
              type="file"
              className="hidden"
              multiple
              accept={DOCUMENT_ACCEPT}
              onChange={(e) => handleFiles(e.target.files)}
            />
          </div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Documents: PDF, Word or Excel, max 25 MB. Photos are taken live and stamped with location,
          date, time and device. Files are stored privately.
        </p>
      </Card>

      <Card className="overflow-hidden shadow-soft">
        <div className="border-b border-border px-4 py-3 text-sm font-semibold">
          Document register ({docs.length})
        </div>
        {docs.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            No documents uploaded yet.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>Uploaded</TableHead>
                <TableHead>File</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {docs.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-muted-foreground" />
                      {d.title}
                    </div>
                  </TableCell>
                  <TableCell>
                    {d.doc_type ? <Badge variant="outline">{d.doc_type}</Badge> : "—"}
                  </TableCell>
                  <TableCell className="text-xs">{fmtSize(d.file_size_bytes)}</TableCell>
                  <TableCell className="text-xs">
                    {new Date(d.created_at).toLocaleDateString()}
                  </TableCell>
                  <TableCell>
                    {d.storage_path || d.file_url ? (
                      <Button size="sm" variant="ghost" onClick={() => openFile(d)}>
                        <Download className="mr-1 h-4 w-4" /> Open
                      </Button>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        if (confirm("Delete this document?")) del.mutate(d);
                      }}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      {previewDialog}
    </div>
  );
}
