import { StampedCameraButton } from "@/components/stamped-camera";
import {
  DOCUMENT_ACCEPT,
  GALLERY_PHOTO_REFUSED,
  photoTitle,
  refuseGalleryPhotos,
} from "@/lib/photo-stamp";
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { saveBlob } from "@/lib/download";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

const BUCKET = "accreditation-documents";

const DOC_TYPES = [
  "Bursary funder accreditation certificate",
  "Accreditation application form",
  "Lease agreement template",
  "Occupancy certificate",
  "Fire compliance certificate",
  "Electrical CoC",
  "Health & safety certificate",
  "Insurance certificate",
  "Tax clearance / PIN",
  "Proof of ownership / title deed",
  "Other",
];

type DocRow = {
  id: string;
  accommodation_id: string | null;
  title: string;
  doc_type: string | null;
  storage_path: string | null;
  file_url: string | null;
  file_size_bytes: number | null;
  expires_on: string | null;
  created_at: string;
};

const fmtSize = (b: number | null) => {
  if (!b) return "—";
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
};

const daysLeft = (d: string | null) => {
  if (!d) return null;
  return Math.ceil((new Date(`${d}T00:00:00`).getTime() - Date.now()) / 86_400_000);
};

function ExpiryBadge({ expires_on }: { expires_on: string | null }) {
  const left = daysLeft(expires_on);
  if (left === null) return <span className="text-xs text-muted-foreground">No expiry</span>;
  const label = new Date(`${expires_on}T00:00:00`).toLocaleDateString("en-ZA");
  if (left < 0) return <Badge variant="destructive">Expired {label}</Badge>;
  if (left <= 60)
    return (
      <Badge className="bg-warning text-warning-foreground hover:bg-warning">
        Expires {label} · {left}d
      </Badge>
    );
  return <Badge variant="secondary">Valid to {label}</Badge>;
}

function BuildingDocs({ accommodationId }: { accommodationId: string }) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState("");
  const [docType, setDocType] = useState(DOC_TYPES[0]);
  const [expires, setExpires] = useState("");

  const key = ["building-accreditation-docs", accommodationId];

  const docsQ = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_documents")
        .select(
          "id, accommodation_id, title, doc_type, storage_path, file_url, file_size_bytes, expires_on, created_at",
        )
        .eq("accommodation_id", accommodationId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as DocRow[];
    },
  });

  const del = useMutation({
    mutationFn: async (d: DocRow) => {
      if (d.storage_path) await supabase.storage.from(BUCKET).remove([d.storage_path]);
      const { error } = await supabase.from("accreditation_documents").delete().eq("id", d.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: key });
      toast.success("Document deleted");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [busyId, setBusyId] = useState<string | null>(null);

  const filenameFor = (d: DocRow) => {
    const fromPath = d.storage_path?.split("/").pop()?.replace(/^\d+_/, "");
    return fromPath || `${d.title || "document"}`;
  };

  const download = async (d: DocRow) => {
    setBusyId(d.id);
    try {
      if (d.storage_path) {
        const { data, error } = await supabase.storage.from(BUCKET).download(d.storage_path);
        if (error) throw error;
        saveBlob(data, filenameFor(d));
        toast.success("Document downloaded");
        return;
      }
      if (d.file_url) {
        const res = await fetch(d.file_url);
        if (!res.ok) throw new Error("Could not fetch file");
        saveBlob(await res.blob(), filenameFor(d));
        toast.success("Document downloaded");
        return;
      }
      toast.error("No file attached to this document");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Download failed");
    } finally {
      setBusyId(null);
    }
  };

  const openInTab = async (d: DocRow) => {
    if (!d.storage_path) {
      if (d.file_url) window.open(d.file_url, "_blank", "noreferrer");
      else toast.error("No file attached to this document");
      return;
    }
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(d.storage_path, 300);
    if (error) return toast.error(error.message);
    window.open(data.signedUrl, "_blank", "noreferrer");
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
        const path = `building/${accommodationId}/${Date.now()}_${safe}`;
        const up = await supabase.storage.from(BUCKET).upload(path, file, {
          contentType: file.type || undefined,
          upsert: false,
        });
        if (up.error) {
          toast.error(`${file.name}: ${up.error.message}`);
          continue;
        }
        const { error: insErr } = await supabase.from("accreditation_documents").insert({
          accommodation_id: accommodationId,
          title: title || photoTitle(file.name),
          doc_type: docType,
          storage_path: path,
          file_size_bytes: file.size,
          mime_type: file.type || null,
          expires_on: expires || null,
          uploaded_by: uid,
        } as never);
        if (insErr) toast.error(insErr.message);
      }
      setTitle("");
      setExpires("");
      qc.invalidateQueries({ queryKey: key });
      toast.success("Upload complete");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const docs = docsQ.data ?? [];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-4">
        <div>
          <Label className="text-xs">Title (optional)</Label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            placeholder="Defaults to filename"
          />
        </div>
        <div>
          <Label className="text-xs">Document type</Label>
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
        <div>
          <Label className="text-xs">Expiry date</Label>
          <Input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <StampedCameraButton
            size="default"
            disabled={uploading}
            multiple
            context="Building document"
            accommodationId={accommodationId}
            label="Photo"
            onCapture={(f) => handleFiles(f)}
          />
          <Button disabled={uploading} onClick={() => inputRef.current?.click()}>
            {uploading ? (
              <Loader2 className="mr-1 h-4 w-4 animate-spin" />
            ) : (
              <Upload className="mr-1 h-4 w-4" />
            )}
            Upload
          </Button>
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            accept={DOCUMENT_ACCEPT}
            onChange={(e) => void handleFiles(e.target.files)}
          />
        </div>
      </div>

      {docsQ.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading documents…
        </div>
      ) : docsQ.error ? (
        <div className="text-sm text-destructive">{(docsQ.error as Error).message}</div>
      ) : docs.length === 0 ? (
        <div className="text-sm text-muted-foreground">
          No accreditation documents uploaded for this building yet.
        </div>
      ) : (
        <div className="space-y-2">
          {docs.map((d) => (
            <div
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="truncate text-sm font-medium">{d.title}</span>
                  {d.doc_type ? <Badge variant="outline">{d.doc_type}</Badge> : null}
                  <ExpiryBadge expires_on={d.expires_on} />
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {fmtSize(d.file_size_bytes)} · Uploaded{" "}
                  {new Date(d.created_at).toLocaleDateString("en-ZA")}
                </div>
              </div>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busyId === d.id}
                  onClick={() => void download(d)}
                >
                  {busyId === d.id ? (
                    <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="mr-1 h-4 w-4" />
                  )}{" "}
                  Download
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void openInTab(d)}>
                  <ExternalLink className="mr-1 h-4 w-4" /> View
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => {
                    if (confirm("Delete this document?")) del.mutate(d);
                  }}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Per-building accreditation document register with expiry tracking. */
export function BuildingAccreditationDocuments({
  buildings,
}: {
  buildings: { id: string; name: string }[];
}) {
  const list = useMemo(() => buildings ?? [], [buildings]);
  if (list.length === 0) return null;

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <FolderOpen className="h-4 w-4 text-primary" /> Accreditation documents
        </CardTitle>
        <CardDescription>
          Upload and view bursary-funder (NSFAS) accreditation files per building, with expiry dates
          so renewals aren't missed.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Accordion type="multiple" className="w-full">
          {list.map((b) => (
            <AccordionItem key={b.id} value={b.id}>
              <AccordionTrigger className="text-sm font-medium">{b.name}</AccordionTrigger>
              <AccordionContent>
                <BuildingDocs accommodationId={b.id} />
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </CardContent>
    </Card>
  );
}
