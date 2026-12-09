import {
  DOCUMENT_ACCEPT,
  GALLERY_PHOTO_REFUSED,
  isImageFile,
  refuseGalleryPhotos,
} from "@/lib/photo-stamp";
import { StampedCameraButton } from "@/components/stamped-camera";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { BackButton } from "@/components/back-button";
import { toast } from "sonner";
import {
  Loader2,
  FileCheck2,
  Upload,
  CircleDot,
  CheckCircle2,
  CreditCard,
  KeyRound,
  Download,
} from "lucide-react";

export const Route = createFileRoute("/portal/housing/applications/$id")({
  head: () => ({
    meta: [
      { title: "My application — Grow-Link" },
      {
        name: "description",
        content:
          "Track your accommodation application, upload documents and see what happens next.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ApplicationTracker,
});

const BUCKET = "application-documents";
const MAX_BYTES = 10 * 1024 * 1024;

const REQUIRED_DOCS = [
  { key: "id_copy", label: "Copy of ID", hint: "ID document, smart card or passport" },
  {
    key: "proof_of_registration",
    label: "Proof of registration",
    hint: "Official university registration letter",
  },
  {
    key: "proof_of_funding",
    label: "Proof of funding",
    hint: "Bursary award letter, NSFAS confirmation or sponsor letter",
  },
] as const;

const OPTIONAL_DOCS = [
  {
    key: "lease_agreement",
    label: "Signed lease agreement",
    hint: "Upload once your lease is signed",
  },
] as const;

/** The journey every application follows, in order. */
const STEPS = [
  { key: "submitted", label: "Application submitted", detail: "We have your application." },
  {
    key: "documents",
    label: "Documents received",
    detail: "ID, registration and funding proof uploaded.",
  },
  {
    key: "under_review",
    label: "Under review",
    detail: "Student Housing staff are checking your details.",
  },
  { key: "approved", label: "Approved", detail: "Your application was accepted." },
  { key: "room_allocated", label: "Room allocated", detail: "You have a room and a lease." },
  { key: "rent", label: "Rent payable", detail: "Pay your monthly rent from the portal." },
] as const;

function ApplicationTracker() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["portal-application", id],
    queryFn: async () => {
      const [app, docs] = await Promise.all([
        supabase
          .from("applications")
          .select(
            "id, academic_year, status, submitted_at, approved_at, allocated_at, reviewed_at, rejected_at, reason_detail, preferred_room_type, student_id",
          )
          .eq("id", id)
          .maybeSingle(),
        supabase
          .from("application_documents")
          .select("id, doc_type, title, created_at, storage_path")
          .eq("application_id", id)
          .order("created_at", { ascending: false }),
      ]);
      if (app.error) throw app.error;
      return { app: app.data, docs: docs.data ?? [] };
    },
  });

  const app = q.data?.app as
    | {
        id: string;
        academic_year: number;
        status: string;
        submitted_at: string;
        approved_at: string | null;
        allocated_at: string | null;
        reviewed_at: string | null;
        rejected_at: string | null;
        reason_detail: string | null;
        student_id: string;
      }
    | null
    | undefined;
  const docs = q.data?.docs ?? [];
  const have = new Set(docs.map((d) => d.doc_type));

  /** Short-lived private link — only the owner of the file can create one. */
  const openDoc = async (path: string) => {
    setBusy(path);
    try {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 120, {
        download: true,
      });
      if (error || !data?.signedUrl) throw new Error(error?.message ?? "Link unavailable.");
      window.open(data.signedUrl, "_blank", "noopener");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "We could not open that document.");
    } finally {
      setBusy(null);
    }
  };

  const upload = async (docKey: string, file: File) => {
    if (file.size > MAX_BYTES) return toast.error("That file is larger than 10 MB.");
    setBusy(docKey);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) throw new Error("Please sign in again.");
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "bin";
      const path = `${uid}/${id}/${docKey}-${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type });
      if (up.error) throw new Error(up.error.message);
      const ins = await supabase.from("application_documents").insert({
        application_id: id,
        doc_type: docKey,
        title: file.name,
        storage_path: path,
        file_size_bytes: file.size,
        mime_type: file.type,
        uploaded_by: uid,
      });
      if (ins.error) throw new Error(ins.error.message);
      toast.success("Document uploaded.");
      await qc.invalidateQueries({ queryKey: ["portal-application", id] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(null);
    }
  };

  if (q.isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!app) {
    return (
      <div className="space-y-4">
        <BackButton />
        <p className="text-sm text-muted-foreground">
          We could not find that application.{" "}
          <Link to="/portal/housing" className="text-primary underline underline-offset-2">
            Back to my housing
          </Link>
        </p>
      </div>
    );
  }

  const missingRequired = REQUIRED_DOCS.filter((d) => !have.has(d.key));
  const docsComplete = missingRequired.length === 0;
  const rejected = app.status === "rejected" || app.status === "withdrawn";

  const doneStep = (key: string) => {
    switch (key) {
      case "submitted":
        return true;
      case "documents":
        return docsComplete;
      case "under_review":
        return (
          !!app.reviewed_at || ["under_review", "approved", "room_allocated"].includes(app.status)
        );
      case "approved":
        return !!app.approved_at || ["approved", "room_allocated"].includes(app.status);
      case "room_allocated":
        return !!app.allocated_at || app.status === "room_allocated";
      case "rent":
        return app.status === "room_allocated";
      default:
        return false;
    }
  };

  return (
    <div className="space-y-6">
      <BackButton />
      <div>
        <h1 className="font-serif text-xl font-semibold tracking-tight sm:text-2xl md:text-3xl">
          Application for {app.academic_year}
        </h1>
        <p className="text-sm text-muted-foreground">
          Submitted {new Date(app.submitted_at).toLocaleDateString("en-ZA")} ·{" "}
          <Badge variant={rejected ? "destructive" : "secondary"} className="capitalize">
            {String(app.status).replace(/_/g, " ")}
          </Badge>
        </p>
      </div>

      {rejected ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">This application was not successful</CardTitle>
            <CardDescription>
              {app.reason_detail || "Student Housing staff closed this application."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm">
              <Link to="/portal/housing/apply" search={{ accommodation: undefined }}>
                Start a new application
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Where your application is</CardTitle>
            <CardDescription>Each step happens in order.</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="space-y-4">
              {STEPS.map((step) => {
                const done = doneStep(step.key);
                return (
                  <li key={step.key} className="flex gap-3">
                    {done ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
                    ) : (
                      <CircleDot
                        className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground"
                        aria-hidden
                      />
                    )}
                    <div>
                      <div className={done ? "font-medium" : "font-medium text-muted-foreground"}>
                        {step.label}
                      </div>
                      <p className="text-xs text-muted-foreground">{step.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your documents</CardTitle>
          <CardDescription>
            {docsComplete
              ? "All required documents are in — nothing more is needed from you."
              : `Still missing: ${missingRequired.map((d) => d.label).join(", ")}.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {[...REQUIRED_DOCS, ...OPTIONAL_DOCS].map((d) => {
            const uploaded = docs.filter((x) => x.doc_type === d.key);
            const required = REQUIRED_DOCS.some((r) => r.key === d.key);
            const inputId = `upload-${d.key}`;
            return (
              <div key={d.key} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Label htmlFor={inputId} className="cursor-pointer">
                      {d.label} {required ? <span className="text-destructive">*</span> : null}
                    </Label>
                    <p className="text-xs text-muted-foreground">{d.hint}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {uploaded.length ? (
                      <>
                        <Badge variant="secondary" className="max-w-[12rem] truncate">
                          <FileCheck2 className="mr-1 h-3 w-3 shrink-0" />
                          <span className="truncate">{uploaded[0].title}</span>
                        </Badge>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy === uploaded[0].storage_path}
                          onClick={() => void openDoc(uploaded[0].storage_path as string)}
                        >
                          {busy === uploaded[0].storage_path ? (
                            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                          ) : (
                            <Download className="mr-1 h-4 w-4" />
                          )}
                          Download
                        </Button>
                      </>
                    ) : (
                      <Badge variant="outline">{required ? "Missing" : "Not needed yet"}</Badge>
                    )}
                    <StampedCameraButton
                      context="Housing application document"
                      disabled={busy === d.key}
                      onCapture={(f) => {
                        if (f[0]) void upload(d.key, f[0]);
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      asChild
                      disabled={busy === d.key}
                    >
                      <label htmlFor={inputId} className="cursor-pointer">
                        {busy === d.key ? (
                          <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                        ) : (
                          <Upload className="mr-1 h-4 w-4" />
                        )}
                        {uploaded.length ? "Replace PDF" : "Upload PDF"}
                      </label>
                    </Button>
                    <input
                      id={inputId}
                      type="file"
                      className="sr-only"
                      accept="application/pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f && isImageFile(f)) {
                          toast.error(GALLERY_PHOTO_REFUSED);
                          return;
                        }
                        if (f) void upload(d.key, f);
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">What happens next</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link to="/portal/housing/tenancy">
              <KeyRound className="mr-1 h-4 w-4" /> My tenancy
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link to="/portal/lease">
              <KeyRound className="mr-1 h-4 w-4" /> Lease &amp; house rules
            </Link>
          </Button>
          <Button asChild size="sm">
            <Link to="/portal/housing/rent">
              <CreditCard className="mr-1 h-4 w-4" /> Pay my rent
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
