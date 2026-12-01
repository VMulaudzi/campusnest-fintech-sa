import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Download, Mail, Save } from "lucide-react";
import { downloadCSV, type ExportCol } from "@/lib/table-export";
import { runDownload } from "@/lib/download-status";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/enquiries")({
  head: () => ({
    meta: [
      { title: "Partner enquiries — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Track every partnership proposal and contact request submitted to Grow-Link: search, filter by status, add notes and download a spreadsheet.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="enquiries">
      <Page />
    </RequireModule>
  ),
});

type EnquiryStatus = "new" | "in_progress" | "awaiting_reply" | "won" | "closed";

const STATUSES: { value: EnquiryStatus; label: string; variant: "default" | "secondary" | "outline" | "destructive" }[] = [
  { value: "new", label: "New", variant: "default" },
  { value: "in_progress", label: "In progress", variant: "secondary" },
  { value: "awaiting_reply", label: "Awaiting reply", variant: "outline" },
  { value: "won", label: "Partnered", variant: "secondary" },
  { value: "closed", label: "Closed", variant: "outline" },
];

const statusMeta = (s: EnquiryStatus) => STATUSES.find((x) => x.value === s) ?? STATUSES[0]!;

type Enquiry = {
  id: string;
  name: string;
  email: string;
  organization: string | null;
  role: string | null;
  message: string;
  created_at: string;
  status: EnquiryStatus;
  internal_notes: string | null;
  updated_at: string | null;
};

const cols: ExportCol<Enquiry>[] = [
  { header: "Received", value: (r) => new Date(r.created_at).toISOString() },
  { header: "Status", value: (r) => statusMeta(r.status).label },
  { header: "Name", value: (r) => r.name },
  { header: "Email", value: (r) => r.email },
  { header: "Institution / organisation", value: (r) => r.organization ?? "" },
  { header: "Role", value: (r) => r.role ?? "" },
  { header: "Message", value: (r) => r.message.replace(/\s*\n\s*/g, " ") },
  { header: "Internal notes", value: (r) => (r.internal_notes ?? "").replace(/\s*\n\s*/g, " ") },
];

function Page() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | EnquiryStatus>("all");
  const [audienceFilter, setAudienceFilter] = useState<"all" | "institution" | "funder">("all");
  const [notes, setNotes] = useState<Record<string, string>>({});

  const enquiries = useQuery({
    queryKey: ["partner-enquiries"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contact_requests")
        .select("id, name, email, organization, role, message, created_at, status, internal_notes, updated_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Enquiry[];
    },
  });

  const update = useMutation({
    mutationFn: async (vars: { id: string; status?: EnquiryStatus; internal_notes?: string }) => {
      const { id, ...patch } = vars;
      const { error } = await supabase.from("contact_requests").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["partner-enquiries"] });
      toast.success("Enquiry updated.");
    },
    onError: () => toast.error("We could not save that change. Please try again."),
  });

  const counts = useMemo(() => {
    const list = enquiries.data ?? [];
    const map = new Map<EnquiryStatus, number>();
    for (const r of list) map.set(r.status, (map.get(r.status) ?? 0) + 1);
    return map;
  }, [enquiries.data]);

  const rows = useMemo(() => {
    const list = enquiries.data ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (audienceFilter !== "all") {
        const role = (r.role ?? "").toLowerCase();
        const isFunder = role.includes("funder") || role.includes("bursary");
        if (audienceFilter === "funder" ? !isFunder : isFunder) return false;
      }
      if (!q) return true;
      return [r.name, r.email, r.organization, r.role, r.message, r.internal_notes]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [enquiries.data, search, statusFilter, audienceFilter]);

  const exportCsv = async () => {
    if (rows.length === 0) {
      toast.error("There is nothing to download yet.");
      return;
    }
    const filename = `grow-link-partner-enquiries-${new Date().toISOString().slice(0, 10)}.csv`;
    const ok = await runDownload({
      filename,
      produce: () => downloadCSV(filename, rows, cols),
    });
    if (ok) toast.success(`Downloaded ${rows.length} enquir${rows.length === 1 ? "y" : "ies"}.`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Demo requests & enquiries"
        description="Every demo request from institutions and funders, plus other contact requests — newest first. Tag each one with where it stands, reply by email, keep private notes, and download the list as a spreadsheet."
      />

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {STATUSES.map((s) => (
          <button
            key={s.value}
            type="button"
            onClick={() => setStatusFilter(statusFilter === s.value ? "all" : s.value)}
            aria-pressed={statusFilter === s.value}
            className={`rounded-lg border p-3 text-left transition-colors hover:bg-accent ${
              statusFilter === s.value ? "border-primary bg-accent" : ""
            }`}
          >
            <p className="text-2xl font-semibold">{counts.get(s.value) ?? 0}</p>
            <p className="text-sm text-muted-foreground">{s.label}</p>
          </button>
        ))}
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <CardTitle>All enquiries</CardTitle>
            <CardDescription>
              {enquiries.isLoading
                ? "Loading…"
                : `${rows.length} of ${enquiries.data?.length ?? 0} shown`}
            </CardDescription>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, institution…"
              className="sm:w-64"
              aria-label="Search enquiries"
            />
            <Select
              value={audienceFilter}
              onValueChange={(v) => setAudienceFilter(v as "all" | "institution" | "funder")}
            >
              <SelectTrigger className="sm:w-48" aria-label="Filter by audience">
                <SelectValue placeholder="All audiences" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All audiences</SelectItem>
                <SelectItem value="institution">Universities & institutions</SelectItem>
                <SelectItem value="funder">Funders & bursaries</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as "all" | EnquiryStatus)}
            >
              <SelectTrigger className="sm:w-44" aria-label="Filter by status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {STATUSES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={exportCsv} disabled={enquiries.isLoading || rows.length === 0}>
              <Download className="mr-2 h-4 w-4" />
              Download CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {enquiries.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : enquiries.error ? (
            <p className="text-sm text-destructive">
              We could not load the enquiries. Refresh the page to try again.
            </p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {statusFilter === "all" && !search
                ? "No enquiries yet."
                : "Nothing matches this search or status."}
            </p>
          ) : (
            rows.map((r) => {
              const meta = statusMeta(r.status);
              const draft = notes[r.id] ?? r.internal_notes ?? "";
              const dirty = draft !== (r.internal_notes ?? "");
              return (
                <div key={r.id} className="rounded-lg border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">{r.name}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {r.organization || "—"}
                        {r.role ? ` · ${r.role}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                      <Badge variant="secondary">
                        {new Date(r.created_at).toLocaleDateString("en-ZA")}
                      </Badge>
                      <Select
                        value={r.status}
                        onValueChange={(v) =>
                          update.mutate({ id: r.id, status: v as EnquiryStatus })
                        }
                      >
                        <SelectTrigger className="w-40" aria-label={`Status for ${r.name}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {STATUSES.map((s) => (
                            <SelectItem key={s.value} value={s.value}>
                              {s.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button asChild variant="outline" size="sm">
                        <a href={`mailto:${r.email}`}>
                          <Mail className="mr-2 h-4 w-4" />
                          Reply
                        </a>
                      </Button>
                    </div>
                  </div>

                  <p className="mt-3 whitespace-pre-wrap text-sm">{r.message}</p>

                  <div className="mt-3 space-y-2">
                    <label
                      htmlFor={`notes-${r.id}`}
                      className="text-sm font-medium text-muted-foreground"
                    >
                      Internal notes (never shown to the sender)
                    </label>
                    <Textarea
                      id={`notes-${r.id}`}
                      rows={2}
                      value={draft}
                      onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                      placeholder="Who is following up, what was agreed…"
                    />
                    <div className="flex items-center gap-3">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!dirty || update.isPending}
                        onClick={() =>
                          update.mutate(
                            { id: r.id, internal_notes: draft },
                            {
                              onSuccess: () =>
                                setNotes((n) => {
                                  const next = { ...n };
                                  delete next[r.id];
                                  return next;
                                }),
                            },
                          )
                        }
                      >
                        <Save className="mr-2 h-4 w-4" />
                        Save notes
                      </Button>
                      {r.updated_at ? (
                        <span className="text-xs text-muted-foreground">
                          Last updated {new Date(r.updated_at).toLocaleString("en-ZA")}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
