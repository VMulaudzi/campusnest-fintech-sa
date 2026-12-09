import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { getIdDocumentLink } from "@/lib/id-documents.functions";

export const Route = createFileRoute("/admin/privacy-requests")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Privacy requests & ID access — Grow-Link Admin" },
      {
        name: "description",
        content: "Handle POPIA requests and review who opened student ID documents.",
      },
      { property: "og:title", content: "Privacy requests — Grow-Link Admin" },
      {
        property: "og:description",
        content: "Handle POPIA requests and review who opened student ID documents.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PrivacyAdmin,
});

const db = supabase as any;
const fmt = (d: string) => new Date(d).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" });

function PrivacyAdmin() {
  const qc = useQueryClient();
  const openLink = useServerFn(getIdDocumentLink);
  const q = useQuery({
    queryKey: ["admin-privacy"],
    queryFn: async () => {
      const [reqs, docs, log] = await Promise.all([
        db
          .from("privacy_requests")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(200),
        db
          .from("student_id_documents")
          .select("id, user_id, file_name, document_type, retain_until, created_at")
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(200),
        db
          .from("id_document_access_log")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100),
      ]);
      const ids = [
        ...new Set([
          ...(reqs.data ?? []).map((r: any) => r.user_id),
          ...(docs.data ?? []).map((d: any) => d.user_id),
          ...(log.data ?? []).flatMap((l: any) => [l.owner_user_id, l.accessed_by]),
        ]),
      ];
      const { data: profiles } = ids.length
        ? await db.from("profiles").select("id, full_name, email").in("id", ids)
        : { data: [] };
      const name = (id: string) => {
        const p = (profiles ?? []).find((x: any) => x.id === id);
        return p?.full_name || p?.email || id.slice(0, 8);
      };
      return { reqs: reqs.data ?? [], docs: docs.data ?? [], log: log.data ?? [], name };
    },
  });
  if (q.isLoading || !q.data) return <Loader2 className="mx-auto h-6 w-6 animate-spin" />;
  const { reqs, docs, log, name } = q.data;
  const today = new Date().toISOString().slice(0, 10);

  const setStatus = async (id: string, status: string) => {
    const { data } = await supabase.auth.getUser();
    const { error } = await db
      .from("privacy_requests")
      .update({
        status,
        handled_by: data.user?.id,
        resolved_at: ["completed", "declined"].includes(status) ? new Date().toISOString() : null,
      })
      .eq("id", id);
    error
      ? toast.error(error.message)
      : (toast.success("Updated"), qc.invalidateQueries({ queryKey: ["admin-privacy"] }));
  };

  return (
    <div className="space-y-6 p-4">
      <Card>
        <CardHeader>
          <CardTitle>Privacy requests</CardTitle>
          <CardDescription>
            POPIA requires a response within a reasonable time (aim for 30 days).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {reqs.length === 0 && <p className="text-sm text-muted-foreground">No requests yet.</p>}
          {reqs.map((r: any) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm"
            >
              <div>
                <div className="font-medium">
                  {name(r.user_id)} — {r.request_type}
                </div>
                <div className="text-muted-foreground">
                  {fmt(r.created_at)}
                  {r.details ? ` · ${r.details}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{r.status.replace("_", " ")}</Badge>
                <Button size="sm" variant="outline" onClick={() => setStatus(r.id, "in_progress")}>
                  In progress
                </Button>
                <Button size="sm" onClick={() => setStatus(r.id, "completed")}>
                  Done
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setStatus(r.id, "declined")}>
                  Decline
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Student ID documents</CardTitle>
          <CardDescription>Opening one is recorded against your name.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {docs.length === 0 && <p className="text-sm text-muted-foreground">None uploaded yet.</p>}
          {docs.map((d: any) => (
            <div
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm"
            >
              <div>
                <div className="font-medium">
                  {name(d.user_id)} — {d.document_type}
                </div>
                <div className="text-muted-foreground">
                  Keep until {d.retain_until}
                  {d.retain_until < today && (
                    <Badge className="ml-2" variant="destructive">
                      Due for deletion
                    </Badge>
                  )}
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  try {
                    const { url } = await openLink({ data: { id: d.id } });
                    window.open(url, "_blank", "noopener");
                    qc.invalidateQueries({ queryKey: ["admin-privacy"] });
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Not allowed");
                  }
                }}
              >
                View
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>ID access log</CardTitle>
          <CardDescription>Visible to super admins only.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-1 text-sm">
            {log.length === 0 && <li className="text-muted-foreground">No access recorded.</li>}
            {log.map((l: any) => (
              <li key={l.id}>
                {fmt(l.created_at)} — {name(l.accessed_by)} opened {name(l.owner_user_id)}'s ID
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
