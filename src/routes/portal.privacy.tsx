import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import {
  STUDENT_CONSENTS,
  activeConsents,
  recordConsent,
  withdrawConsent,
  type ConsentType,
} from "@/lib/consent";
import { getIdDocumentLink } from "@/lib/id-documents.functions";

export const Route = createFileRoute("/portal/privacy")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "My privacy — Grow-Link Student Portal" },
      { name: "description", content: "Manage your consents, ID document and privacy requests." },
      { property: "og:title", content: "My privacy — Grow-Link" },
      {
        property: "og:description",
        content: "Manage your consents, ID document and privacy requests.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PrivacyPage,
});

const db = supabase as any;
const fmt = (d: string) => new Date(d).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" });

function PrivacyPage() {
  const qc = useQueryClient();
  const openLink = useServerFn(getIdDocumentLink);
  const [reqType, setReqType] = useState("access");
  const [details, setDetails] = useState("");

  const q = useQuery({
    queryKey: ["my-privacy"],
    queryFn: async () => {
      const { data } = await supabase.auth.getUser();
      const uid = data.user!.id;
      const [consents, docs, reqs, log] = await Promise.all([
        activeConsents(uid),
        db
          .from("student_id_documents")
          .select("*")
          .eq("user_id", uid)
          .is("deleted_at", null)
          .order("created_at", { ascending: false }),
        db
          .from("privacy_requests")
          .select("*")
          .eq("user_id", uid)
          .order("created_at", { ascending: false }),
        db
          .from("id_document_access_log")
          .select("id, action, accessed_by, created_at")
          .eq("owner_user_id", uid)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      return { uid, consents, docs: docs.data ?? [], reqs: reqs.data ?? [], log: log.data ?? [] };
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["my-privacy"] });

  if (q.isLoading || !q.data) return <Loader2 className="mx-auto h-6 w-6 animate-spin" />;
  const { uid, consents, docs, reqs, log } = q.data;
  const isActive = (t: ConsentType) =>
    consents.some((c) => c.consent_type === t && !c.withdrawn_at);

  const toggle = async (t: ConsentType, on: boolean) => {
    try {
      on
        ? await recordConsent(uid, t, { userAgent: navigator.userAgent })
        : await withdrawConsent(uid, t);
      toast.success(on ? "Consent given." : "Consent withdrawn.");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  const view = async (id: string) => {
    try {
      const { url } = await openLink({ data: { id } });
      window.open(url, "_blank", "noopener");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open");
    }
  };

  const remove = async (d: any) => {
    await supabase.storage.from("student-id-documents").remove([d.storage_path]);
    const { error } = await db.from("student_id_documents").delete().eq("id", d.id);
    error ? toast.error(error.message) : (toast.success("Deleted."), refresh());
  };

  const submitReq = async () => {
    const { error } = await db
      .from("privacy_requests")
      .insert({
        user_id: uid,
        request_type: reqType,
        details: details.trim().slice(0, 2000) || null,
      });
    if (error) return toast.error(error.message);
    toast.success("Request sent. We respond within 30 days.");
    setDetails("");
    refresh();
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="font-serif">My consents</CardTitle>
          <CardDescription>
            See what you agreed to.{" "}
            <Link to="/privacy-policy" className="underline">
              Read the privacy policy
            </Link>
            .
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {STUDENT_CONSENTS.map((c) => {
            const on = isActive(c.type);
            return (
              <div
                key={c.type}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
              >
                <div>
                  <div className="font-medium">{c.label}</div>
                  <Badge variant={on ? "default" : "secondary"}>{on ? "Given" : "Not given"}</Badge>
                </div>
                {c.required ? (
                  <span className="text-xs text-muted-foreground">
                    Required — ask for deletion below to stop
                  </span>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => toggle(c.type, !on)}>
                    {on ? "Withdraw" : "Give consent"}
                  </Button>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {docs.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="font-serif">My ID document</CardTitle>
            <CardDescription>
              We are not collecting new ID documents right now. Anything already stored stays
              private — links expire after 5 minutes and every view is recorded.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {docs.map((d: any) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
              >
                <div>
                  <div className="font-medium">{d.file_name}</div>
                  <div className="text-muted-foreground">
                    Uploaded {fmt(d.created_at)} · kept until {d.retain_until}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => view(d.id)}>
                    View
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => remove(d)}>
                    Delete
                  </Button>
                </div>
              </div>
            ))}
            {log.length > 0 && (
              <div className="text-sm">
                <div className="mb-1 font-medium">Who opened my ID</div>
                <ul className="space-y-1 text-muted-foreground">
                  {log.map((l: any) => (
                    <li key={l.id}>
                      {fmt(l.created_at)} —{" "}
                      {l.accessed_by === uid ? "You" : "Grow-Link / university staff"}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="font-serif">Ask about my information</CardTitle>
          <CardDescription>
            Request a copy, a correction, deletion, or object to how we use it.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Select value={reqType} onValueChange={setReqType}>
            <SelectTrigger className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="access">Send me a copy</SelectItem>
              <SelectItem value="correction">Correct my information</SelectItem>
              <SelectItem value="deletion">Delete my information</SelectItem>
              <SelectItem value="objection">I object to a use</SelectItem>
            </SelectContent>
          </Select>
          <Textarea
            maxLength={2000}
            placeholder="Anything we should know (optional)"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
          />
          <Button onClick={submitReq}>Send request</Button>
          {reqs.map((r: any) => (
            <div
              key={r.id}
              className="flex items-center justify-between rounded border p-2 text-sm"
            >
              <span>
                {r.request_type} · {fmt(r.created_at)}
              </span>
              <Badge variant="secondary">{r.status.replace("_", " ")}</Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
