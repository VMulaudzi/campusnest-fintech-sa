import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Download, Megaphone, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  MESSAGE_KINDS,
  cleanAudience,
  describeAudience,
  messageKindLabel,
  type AlumniAudience,
  type MessageKind,
} from "@/lib/alumni-office";
import { EMPLOYMENT_STATUSES, employmentLabel } from "@/lib/alumni";
import { downloadCSV } from "@/lib/table-export";
import { usePartners } from "@/components/alumni-office-partners";

type AlumniMessage = Database["public"]["Tables"]["alumni_messages"]["Row"];

export type ComposeDraft = {
  kind?: MessageKind;
  subject?: string;
  body?: string;
  link_url?: string;
  audience?: AlumniAudience;
};

const TEMPLATES: Array<{ label: string; draft: ComposeDraft }> = [
  {
    label: "Event invitation",
    draft: {
      kind: "event",
      subject: "You're invited: alumni networking evening",
      body: "Join fellow graduates and current students for an evening of networking. Reply via the RSVP link so we can plan seating.",
    },
  },
  {
    label: "Share an opportunity",
    draft: {
      kind: "opportunity",
      subject: "New opportunity for our graduates",
      body: "One of our partners is recruiting. Have a look at the listing and apply before the closing date.",
    },
  },
  {
    label: "Call for mentors",
    draft: {
      kind: "mentorship",
      subject: "Help a student find their way — become a mentor",
      body: "Current students are asking for guidance in your field. Turn on 'Open to mentor' on your Alumni & mentors page — it takes one minute and you choose how much time you give.",
      audience: { mentors: "not" },
    },
  },
];

export function MessagesPanel({
  universityId,
  draft,
  onDraftUsed,
}: {
  universityId: string;
  draft: ComposeDraft | null;
  onDraftUsed: () => void;
}) {
  const qc = useQueryClient();
  const partners = usePartners(universityId);
  const [kind, setKind] = useState<MessageKind>("general");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [yearFrom, setYearFrom] = useState("");
  const [yearTo, setYearTo] = useState("");
  const [statuses, setStatuses] = useState<string[]>([]);
  const [field, setField] = useState("");
  const [mentors, setMentors] = useState<"any" | "only" | "not">("any");
  const [partnerId, setPartnerId] = useState("");

  const apply = (d: ComposeDraft) => {
    if (d.kind) setKind(d.kind);
    if (d.subject !== undefined) setSubject(d.subject);
    if (d.body !== undefined) setBody(d.body);
    if (d.link_url !== undefined) setLink(d.link_url);
    const a = d.audience ?? {};
    setYearFrom(a.year_from ? String(a.year_from) : "");
    setYearTo(a.year_to ? String(a.year_to) : "");
    setStatuses(a.statuses ?? []);
    setField(a.field ?? "");
    setMentors(a.mentors ?? "any");
    setPartnerId(a.partner_id ?? "");
  };

  useEffect(() => {
    if (draft) {
      apply(draft);
      onDraftUsed();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  const audience = useMemo(
    () =>
      cleanAudience({
        year_from: yearFrom ? Number(yearFrom) : null,
        year_to: yearTo ? Number(yearTo) : null,
        statuses,
        field,
        mentors,
        partner_id: partnerId || null,
      }),
    [yearFrom, yearTo, statuses, field, mentors, partnerId],
  );

  // Wait for typing to settle before asking who is in the group.
  const [settled, setSettled] = useState(audience);
  useEffect(() => {
    const t = setTimeout(() => setSettled(audience), 350);
    return () => clearTimeout(t);
  }, [audience]);

  const reach = useQuery({
    queryKey: ["ao-audience", universityId, settled],
    enabled: !!universityId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("alumni_audience", {
        _university_id: universityId,
        _audience: settled as never,
      });
      if (error) throw error;
      return data ?? [];
    },
  });
  const notifyCount = (reach.data ?? []).filter((r) => r.can_notify).length;
  const offline = (reach.data ?? []).filter((r) => !r.can_notify);
  const offlineEmails = offline.map((r) => r.email).filter((e): e is string => !!e);

  const events = useQuery({
    queryKey: ["up-alumni-events", universityId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("alumni_events")
        .select("*")
        .eq("university_id", universityId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const history = useQuery({
    queryKey: ["ao-messages", universityId],
    queryFn: async (): Promise<AlumniMessage[]> => {
      const { data, error } = await supabase
        .from("alumni_messages")
        .select("*")
        .eq("university_id", universityId)
        .order("sent_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });

  const send = useMutation({
    mutationFn: async () => {
      if (subject.trim().length < 3) throw new Error("Add a subject.");
      if (body.trim().length < 10) throw new Error("Write a message of at least 10 characters.");
      const l = link.trim();
      if (l && !/^https?:\/\/\S+$/i.test(l)) throw new Error("Links must start with https://");
      const { data, error } = await supabase.rpc("send_alumni_message", {
        _university_id: universityId,
        _kind: kind,
        _subject: subject.trim(),
        _body: body.trim(),
        _link_url: l,
        _audience: audience as never,
      });
      if (error) throw error;
      return data as { notified: number; without_account: number };
    },
    onSuccess: (res) => {
      toast.success(
        `Sent to ${res.notified} graduate${res.notified === 1 ? "" : "s"}` +
          (res.without_account ? ` · ${res.without_account} still need to join — copy their emails to reach them.` : ""),
      );
      setSubject("");
      setBody("");
      setLink("");
      void qc.invalidateQueries({ queryKey: ["ao-messages", universityId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const partnerName = (id: string) => (partners.data ?? []).find((p) => p.id === id)?.name;
  const toggleStatus = (id: string) =>
    setStatuses((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const copyEmails = async () => {
    try {
      await navigator.clipboard.writeText(offlineEmails.join("; "));
      toast.success(`${offlineEmails.length} email addresses copied — paste them into BCC.`);
    } catch {
      toast.error("Could not copy — use Download list instead.");
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base"><Megaphone className="h-4 w-4 text-primary" aria-hidden /> New message to alumni</CardTitle>
          <CardDescription>
            Graduates who have joined get it in their Grow-Link notifications and on their Alumni page. For the rest, copy their email addresses.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {TEMPLATES.map((t) => (
              <Button key={t.label} size="sm" variant="outline" onClick={() => apply(t.draft)}>{t.label}</Button>
            ))}
            {(events.data ?? []).filter((e) => e.is_published).length > 0 && (
              <Select
                value=""
                onValueChange={(id) => {
                  const ev = (events.data ?? []).find((e) => e.id === id);
                  if (!ev) return;
                  apply({
                    kind: ev.kind === "news" ? "news" : "event",
                    subject: ev.title,
                    body: [
                      ev.body,
                      ev.starts_at ? `When: ${new Date(ev.starts_at).toLocaleString("en-ZA", { dateStyle: "full", timeStyle: "short" })}` : null,
                      ev.location ? `Where: ${ev.location}` : null,
                    ].filter(Boolean).join("\n") || ev.title,
                    link_url: ev.link_url ?? "",
                  });
                }}
              >
                <SelectTrigger className="h-9 w-auto min-w-[12rem]" aria-label="Use a published event"><SelectValue placeholder="Use a published event…" /></SelectTrigger>
                <SelectContent>
                  {(events.data ?? []).filter((e) => e.is_published).map((e) => (
                    <SelectItem key={e.id} value={e.id}>{e.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
            <div className="space-y-1">
              <Label htmlFor="msg-kind">About</Label>
              <Select value={kind} onValueChange={(v) => setKind(v as MessageKind)}>
                <SelectTrigger id="msg-kind"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {MESSAGE_KINDS.map((k) => <SelectItem key={k.id} value={k.id}>{k.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="msg-subject">Subject</Label>
              <Input id="msg-subject" maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="msg-body">Message</Label>
            <Textarea id="msg-body" rows={5} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="msg-link">Link (RSVP, listing or more info — optional)</Label>
            <Input id="msg-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
          </div>

          <div className="space-y-3 rounded-md border bg-muted/30 p-3">
            <p className="text-sm font-medium">Who should receive it?</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="aud-from">Graduated from</Label>
                <Input id="aud-from" type="number" inputMode="numeric" placeholder="Any year" value={yearFrom} onChange={(e) => setYearFrom(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="aud-to">Graduated up to</Label>
                <Input id="aud-to" type="number" inputMode="numeric" placeholder="Any year" value={yearTo} onChange={(e) => setYearTo(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="aud-field">Field or qualification</Label>
                <Input id="aud-field" placeholder="e.g. Education" value={field} onChange={(e) => setField(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="aud-mentors">Mentors</Label>
                <Select value={mentors} onValueChange={(v) => setMentors(v as typeof mentors)}>
                  <SelectTrigger id="aud-mentors"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">Everyone</SelectItem>
                    <SelectItem value="only">Only mentors</SelectItem>
                    <SelectItem value="not">Not yet mentoring</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Employment status</Label>
              <div className="flex flex-wrap gap-1.5">
                {EMPLOYMENT_STATUSES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleStatus(s.id)}
                    aria-pressed={statuses.includes(s.id)}
                    className={`rounded-full border px-3 py-1 text-xs transition ${statuses.includes(s.id) ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:border-primary/50"}`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
            {(partners.data ?? []).length > 0 && (
              <div className="space-y-1">
                <Label htmlFor="aud-partner">Linked to partner</Label>
                <Select value={partnerId || "__any"} onValueChange={(v) => setPartnerId(v === "__any" ? "" : v)}>
                  <SelectTrigger id="aud-partner" className="sm:max-w-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__any">Any partner</SelectItem>
                    {(partners.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-background p-3 text-sm">
              {reach.isLoading ? (
                <Skeleton className="h-5 w-48" />
              ) : reach.error ? (
                <span className="text-destructive">{(reach.error as Error).message}</span>
              ) : (
                <span>
                  <strong>{notifyCount}</strong> will get it in Grow-Link ·{" "}
                  <strong>{offline.length}</strong> not on Grow-Link yet
                </span>
              )}
              {offline.length > 0 && (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={copyEmails} disabled={!offlineEmails.length}>
                    <Copy className="mr-1 h-4 w-4" /> Copy emails
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      downloadCSV(`alumni-to-email-${new Date().toISOString().slice(0, 10)}`, offline, [
                        { header: "Full name", value: (r) => r.full_name },
                        { header: "Email", value: (r) => r.email },
                        { header: "Graduation year", value: (r) => r.graduation_year },
                      ])
                    }
                  >
                    <Download className="mr-1 h-4 w-4" /> Download list
                  </Button>
                </div>
              )}
            </div>
          </div>

          <Button
            onClick={() => confirm(`Send "${subject.trim() || "this message"}" to ${notifyCount} graduate${notifyCount === 1 ? "" : "s"}?`) && send.mutate()}
            disabled={send.isPending || notifyCount === 0}
          >
            <Send className="mr-1 h-4 w-4" /> {send.isPending ? "Sending…" : `Send to ${notifyCount}`}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Sent messages</CardTitle>
          <CardDescription>Up to 20 messages per day per institution.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {history.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : !(history.data ?? []).length ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nothing sent yet.</p>
          ) : (
            (history.data ?? []).map((m) => (
              <div key={m.id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{messageKindLabel(m.kind)}</Badge>
                  <span className="text-xs text-muted-foreground">
                    {new Date(m.sent_at).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" })}
                  </span>
                </div>
                <div className="mt-1 font-medium">{m.subject}</div>
                <p className="line-clamp-2 text-sm text-muted-foreground">{m.body}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {describeAudience(m.audience as AlumniAudience, { partnerName, statusLabel: employmentLabel })} · {m.notified_count} notified
                  {m.without_account_count ? ` · ${m.without_account_count} not on Grow-Link` : ""}
                </p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
