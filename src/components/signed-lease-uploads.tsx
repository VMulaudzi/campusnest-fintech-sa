import { DocumentOrPhotoPicker } from "@/components/document-or-photo-picker";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, Loader2, Trash2, Upload } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useDocumentPreview } from "@/components/document-preview-dialog";

const BUCKET = "student-signed-leases";

type Row = {
  id: string; student_id: string; accommodation_id: string; file_path: string; file_name: string | null;
  note: string | null; created_at: string;
  student?: { first_name: string | null; last_name: string | null; student_number?: string | null } | null;
  accommodation?: { name: string } | null;
};

/** Student side: upload a signed lease (PDF/photo) and see what they have uploaded. */
export function StudentSignedLeaseUpload({ residences }: { residences: { studentId: string; accommodationId: string; name: string }[] }) {
  const qc = useQueryClient();
  const { preview, previewDialog } = useDocumentPreview();
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const target = residences[0];
  const studentIds = residences.map((r) => r.studentId);

  const list = useQuery({
    queryKey: ["my-signed-leases", studentIds],
    enabled: studentIds.length > 0,
    queryFn: async (): Promise<Row[]> => {
      const { data, error } = await supabase.from("student_signed_leases" as never)
        .select("id, student_id, accommodation_id, file_path, file_name, note, created_at, accommodation:accommodations(name)")
        .in("student_id", studentIds).order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
  });

  const upload = useMutation({
    mutationFn: async () => {
      if (!target) throw new Error("You're not allocated to a residence yet.");
      if (!file) throw new Error("Choose your signed lease file first.");
      const path = `${target.accommodationId}/${target.studentId}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, "_")}`;
      const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file);
      if (upErr) throw upErr;
      const { error } = await supabase.from("student_signed_leases" as never).insert({
        student_id: target.studentId, accommodation_id: target.accommodationId,
        file_path: path, file_name: file.name, note: note.trim() || null,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Signed lease uploaded — your residence can now see it.");
      setFile(null); setNote("");
      void qc.invalidateQueries({ queryKey: ["my-signed-leases"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Upload failed."),
  });

  const remove = useMutation({
    mutationFn: async (r: Row) => {
      await supabase.storage.from(BUCKET).remove([r.file_path]);
      const { error } = await supabase.from("student_signed_leases" as never).delete().eq("id", r.id);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["my-signed-leases"] }),
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not remove."),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Upload your signed lease</CardTitle>
        <CardDescription>
          Signed a paper lease? Upload a PDF or clear photo{target ? ` for ${target.name}` : ""}. Your residence manager and Grow-Link staff will see it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!target ? (
          <p className="text-sm text-muted-foreground">You can upload once you're allocated to a room.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="sl-file">Signed lease (PDF or photo)</Label>
              <DocumentOrPhotoPicker id="sl-file" file={file} onPick={setFile} context="Signed lease" accept="application/pdf,.pdf" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sl-note">Note (optional)</Label>
              <Input id="sl-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. 2026 lease, all pages" />
            </div>
            <Button onClick={() => upload.mutate()} disabled={upload.isPending}>
              {upload.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}Upload
            </Button>
          </div>
        )}
        {list.isLoading ? <Skeleton className="h-10 w-full" /> : (list.data ?? []).length > 0 ? (
          <ul className="divide-y rounded-md border text-sm">
            {(list.data ?? []).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{r.file_name ?? "Signed lease"}</div>
                  <div className="text-xs text-muted-foreground">
                    {r.accommodation?.name ?? ""} · uploaded {new Date(r.created_at).toLocaleString("en-ZA")}{r.note ? ` · ${r.note}` : ""}
                  </div>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => preview({ kind: "storage", bucket: BUCKET, path: r.file_path, filename: r.file_name ?? undefined })}>
                    <Eye className="mr-1 h-4 w-4" />View
                  </Button>
                  <Button size="sm" variant="ghost" aria-label="Remove" onClick={() => remove.mutate(r)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
      {previewDialog}
    </Card>
  );
}

/** Staff / landlord / university side: signed leases uploaded by students at given residences. */
export function SignedLeasesReview({ accommodationIds, title = "Signed leases uploaded by students" }: { accommodationIds: string[]; title?: string }) {
  const { preview, previewDialog } = useDocumentPreview();
  const q = useQuery({
    queryKey: ["signed-leases-review", accommodationIds],
    enabled: accommodationIds.length > 0,
    queryFn: async (): Promise<Row[]> => {
      const { data, error } = await supabase.from("student_signed_leases" as never)
        .select("id, student_id, accommodation_id, file_path, file_name, note, created_at, student:students(first_name, last_name, student_number), accommodation:accommodations(name)")
        .in("accommodation_id", accommodationIds).order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
  });
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>Lease copies students signed on paper and uploaded in their portal.</CardDescription>
      </CardHeader>
      <CardContent>
        {q.isLoading ? <Skeleton className="h-16 w-full" /> : (q.data ?? []).length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">No signed leases uploaded yet.</p>
        ) : (
          <ul className="divide-y rounded-md border text-sm">
            {(q.data ?? []).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <div className="font-medium">
                    {[r.student?.first_name, r.student?.last_name].filter(Boolean).join(" ") || "Student"}
                    {r.student?.student_number ? <span className="text-xs text-muted-foreground"> · {r.student.student_number}</span> : null}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {r.accommodation?.name ?? ""} · {new Date(r.created_at).toLocaleString("en-ZA")}{r.note ? ` · ${r.note}` : ""}
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => preview({ kind: "storage", bucket: "student-signed-leases", path: r.file_path, filename: r.file_name ?? undefined })}>
                  <Eye className="mr-1 h-4 w-4" />Open
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {previewDialog}
    </Card>
  );
}
