import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Briefcase,
  CalendarDays,
  GraduationCap,
  HandHeart,
  Linkedin,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { EMPLOYMENT_STATUSES, MENTOR_TOPICS } from "@/lib/alumni";
import { OPPORTUNITY_TYPES, opportunityTypeLabel } from "@/lib/nexus-fields";

export const Route = createFileRoute("/portal/nexus/alumni")({
  head: () => ({
    meta: [
      { title: "Alumni network — Grow-Link Nexus" },
      {
        name: "description",
        content:
          "Stay connected with your university, share your career progress, mentor students and post jobs for them.",
      },
      { property: "og:title", content: "Alumni network — Grow-Link Nexus" },
      {
        property: "og:description",
        content:
          "Graduates mentor students, share jobs and keep in touch with their university on Grow-Link Nexus.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

type Alumnus = Database["public"]["Tables"]["alumni"]["Row"];

const fmtDate = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleDateString("en-ZA") : "—";

function Page() {
  const me = useQuery({
    queryKey: ["my-alumni"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user)
        return { userId: null, records: [] as Alumnus[], profileUni: null as string | null };
      await supabase.rpc("claim_my_alumni_records");
      const [{ data: records }, { data: profile }] = await Promise.all([
        supabase
          .from("alumni")
          .select("*")
          .eq("user_id", u.user.id)
          .order("graduation_year", { ascending: false }),
        supabase
          .from("student_profiles")
          .select("university_id")
          .eq("user_id", u.user.id)
          .maybeSingle(),
      ]);
      return {
        userId: u.user.id,
        records: (records ?? []) as Alumnus[],
        profileUni: profile?.university_id ?? null,
      };
    },
  });

  const record = me.data?.records[0] ?? null;

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl">
          <GraduationCap className="h-6 w-6 shrink-0 text-primary" /> Alumni network
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Graduates keep in touch with their university, mentor students and share jobs. Students
          can ask an alumnus for advice.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/portal/nexus">Back to Nexus</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/portal/nexus/linkedin">
              <Linkedin className="mr-1 h-4 w-4" /> LinkedIn builder
            </Link>
          </Button>
        </div>
      </div>

      {me.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : record ? (
        <>
          {!record.verified && (
            <Card className="border-accent">
              <CardContent className="p-4 text-sm">
                <strong>Waiting for your university to confirm you.</strong> You can update your
                career details now. Once your university confirms you graduated, you can mentor
                students, post jobs and see alumni events.
              </CardContent>
            </Card>
          )}
          <CareerCard record={record} />
          {record.verified && (
            <>
              <OfficeMessages />
              <MentorCard record={record} />
              <MentorInbox />
              <JobPostCard record={record} />
              <EventsCard />
            </>
          )}
        </>
      ) : (
        <>
          <RegisterCard defaultUniversity={me.data?.profileUni ?? null} />
        </>
      )}
      <FindMentor />
    </div>
  );
}

/* ---------- Messages from the alumni office ---------- */

function OfficeMessages() {
  const q = useQuery({
    queryKey: ["my-alumni-messages"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return [];
      const { data, error } = await supabase
        .from("alumni_message_recipients")
        .select("created_at, alumni_messages!inner(id, kind, subject, body, link_url, sent_at)")
        .eq("user_id", u.user.id)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data ?? []).map(
        (r) =>
          r.alumni_messages as unknown as {
            id: string;
            kind: string;
            subject: string;
            body: string;
            link_url: string | null;
            sent_at: string;
          },
      );
    },
  });
  const rows = q.data ?? [];
  if (!q.isLoading && !rows.length) return null;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Send className="h-4 w-4" /> From your alumni office
        </CardTitle>
        <CardDescription>
          Events, opportunities and news your university sent to graduates.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {q.isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : (
          rows.map((m) => (
            <div key={m.id} className="rounded-md border p-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge variant="outline" className="capitalize">
                  {m.kind}
                </Badge>
                {fmtDate(m.sent_at)}
              </div>
              <div className="mt-1 font-medium">{m.subject}</div>
              <p className="whitespace-pre-line text-sm text-muted-foreground">{m.body}</p>
              {m.link_url && (
                <a
                  href={m.link_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-block text-sm text-primary underline"
                >
                  Open link
                </a>
              )}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

/* ---------- Register as a graduate ---------- */

function RegisterCard({ defaultUniversity }: { defaultUniversity: string | null }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    university_id: defaultUniversity ?? "",
    full_name: "",
    qualification: "",
    field_of_study: "",
    graduation_year: String(new Date().getFullYear()),
    employment_status: "unknown",
  });
  const unis = useQuery({
    queryKey: ["universities-list"],
    enabled: open,
    queryFn: async () =>
      (await supabase.from("universities").select("id, name").order("name")).data ?? [],
  });
  const save = useMutation({
    mutationFn: async () => {
      if (!f.university_id) throw new Error("Choose your university.");
      if (f.full_name.trim().length < 2) throw new Error("Enter your full name.");
      const year = Number(f.graduation_year);
      if (!year || year < 1950 || year > new Date().getFullYear() + 1)
        throw new Error("Check your graduation year.");
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Please sign in again.");
      const { error } = await supabase.from("alumni").insert({
        university_id: f.university_id,
        user_id: u.user.id,
        source: "self",
        full_name: f.full_name.trim(),
        qualification: f.qualification.trim() || null,
        field_of_study: f.field_of_study.trim() || null,
        graduation_year: year,
        employment_status: f.employment_status,
      });
      if (error) {
        if (error.code === "23505")
          throw new Error("You're already on this university's alumni list.");
        throw error;
      }
      await supabase.from("student_profiles").update({ graduated: true }).eq("user_id", u.user.id);
    },
    onSuccess: () => {
      toast.success("Welcome to the alumni network");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["my-alumni"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Have you graduated?</CardTitle>
        <CardDescription>
          Join your university's alumni network to share your career progress, mentor students and
          post jobs. If your university already uploaded your details with this email address, your
          record links automatically; otherwise your university confirms you first.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button onClick={() => setOpen(true)}>
          <GraduationCap className="mr-1 h-4 w-4" /> I'm a graduate — join
        </Button>
      </CardContent>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Join the alumni network</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>University</Label>
              <Select
                value={f.university_id}
                onValueChange={(v) => setF({ ...f, university_id: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choose your university" />
                </SelectTrigger>
                <SelectContent>
                  {(unis.data ?? []).map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Full name</Label>
              <Input
                value={f.full_name}
                onChange={(e) => setF({ ...f, full_name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Qualification</Label>
              <Input
                placeholder="e.g. BEd Senior Phase"
                value={f.qualification}
                onChange={(e) => setF({ ...f, qualification: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Field of study</Label>
              <Input
                value={f.field_of_study}
                onChange={(e) => setF({ ...f, field_of_study: e.target.value })}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Graduation year</Label>
                <Input
                  type="number"
                  value={f.graduation_year}
                  onChange={(e) => setF({ ...f, graduation_year: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>What are you doing now?</Label>
                <Select
                  value={f.employment_status}
                  onValueChange={(v) => setF({ ...f, employment_status: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EMPLOYMENT_STATUSES.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending ? "Joining…" : "Join"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/* ---------- Career status ---------- */

function CareerCard({ record }: { record: Alumnus }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    employment_status: record.employment_status,
    employer_name: record.employer_name ?? "",
    job_title: record.job_title ?? "",
    industry: record.industry ?? "",
    work_location: record.work_location ?? "",
    started_role_on: record.started_role_on ?? "",
    linkedin_url: record.linkedin_url ?? "",
  });
  useEffect(() => {
    setF({
      employment_status: record.employment_status,
      employer_name: record.employer_name ?? "",
      job_title: record.job_title ?? "",
      industry: record.industry ?? "",
      work_location: record.work_location ?? "",
      started_role_on: record.started_role_on ?? "",
      linkedin_url: record.linkedin_url ?? "",
    });
  }, [record]);
  const save = useMutation({
    mutationFn: async () => {
      const url = f.linkedin_url.trim();
      if (
        url &&
        !/^(https?:\/\/)?([a-z]{2,3}\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%]+\/?$/i.test(url)
      ) {
        throw new Error(
          "That doesn't look like a LinkedIn profile link (linkedin.com/in/your-name).",
        );
      }
      const { error } = await supabase
        .from("alumni")
        .update({
          employment_status: f.employment_status,
          employer_name: f.employer_name.trim() || null,
          job_title: f.job_title.trim() || null,
          industry: f.industry.trim() || null,
          work_location: f.work_location.trim() || null,
          started_role_on: f.started_role_on || null,
          linkedin_url: url ? (url.startsWith("http") ? url : `https://${url}`) : null,
        })
        .eq("id", record.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Career details saved — thank you for keeping your university updated");
      qc.invalidateQueries({ queryKey: ["my-alumni"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const working = ["employed", "self_employed", "internship"].includes(f.employment_status);
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Briefcase className="h-4 w-4" /> My career
        </CardTitle>
        <CardDescription>
          {record.qualification ?? "Graduate"}
          {record.graduation_year ? `, class of ${record.graduation_year}` : ""}. Your university
          sees these details; students only see them if you choose to mentor. Last updated{" "}
          {fmtDate(record.status_updated_at)}.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>What are you doing now?</Label>
            <Select
              value={f.employment_status}
              onValueChange={(v) => setF({ ...f, employment_status: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EMPLOYMENT_STATUSES.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>{working ? "Employer / business name" : "Institution (if studying)"}</Label>
            <Input
              value={f.employer_name}
              onChange={(e) => setF({ ...f, employer_name: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>Job title</Label>
            <Input
              value={f.job_title}
              onChange={(e) => setF({ ...f, job_title: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>Industry</Label>
            <Input value={f.industry} onChange={(e) => setF({ ...f, industry: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label>Town or city</Label>
            <Input
              value={f.work_location}
              onChange={(e) => setF({ ...f, work_location: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>Started on</Label>
            <Input
              type="date"
              value={f.started_role_on}
              onChange={(e) => setF({ ...f, started_role_on: e.target.value })}
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label>LinkedIn profile</Label>
            <Input
              placeholder="linkedin.com/in/your-name"
              value={f.linkedin_url}
              onChange={(e) => setF({ ...f, linkedin_url: e.target.value })}
            />
          </div>
        </div>
        <Button onClick={() => save.mutate()} disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save career details"}
        </Button>
      </CardContent>
    </Card>
  );
}

/* ---------- Mentor settings ---------- */

function MentorCard({ record }: { record: Alumnus }) {
  const qc = useQueryClient();
  const [on, setOn] = useState(record.open_to_mentor);
  const [topics, setTopics] = useState<string[]>(record.mentor_topics ?? []);
  const [bio, setBio] = useState(record.mentor_bio ?? "");
  const save = useMutation({
    mutationFn: async () => {
      if (on && !topics.length) throw new Error("Pick at least one topic you can help with.");
      const { error } = await supabase
        .from("alumni")
        .update({ open_to_mentor: on, mentor_topics: topics, mentor_bio: bio.trim() || null })
        .eq("id", record.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(on ? "You're listed as a mentor" : "Mentoring switched off");
      qc.invalidateQueries({ queryKey: ["my-alumni"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <HandHeart className="h-4 w-4" /> Mentor students
        </CardTitle>
        <CardDescription>
          Students from your university will see your name, job, field and the topics below — never
          your email or phone. Only when you accept a request does that one student receive your
          email, phone and LinkedIn.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <label className="flex items-center gap-3 text-sm">
          <Switch checked={on} onCheckedChange={setOn} /> I'm open to mentoring students
        </label>
        {on && (
          <>
            <div className="flex flex-wrap gap-2">
              {MENTOR_TOPICS.map((t) => {
                const active = topics.includes(t);
                return (
                  <Button
                    key={t}
                    type="button"
                    size="sm"
                    variant={active ? "default" : "outline"}
                    onClick={() =>
                      setTopics(active ? topics.filter((x) => x !== t) : [...topics, t])
                    }
                  >
                    {t}
                  </Button>
                );
              })}
            </div>
            <Textarea
              rows={3}
              maxLength={600}
              placeholder="A short note for students — your path since graduating and how you can help"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
            />
          </>
        )}
        <Button onClick={() => save.mutate()} disabled={save.isPending}>
          Save
        </Button>
      </CardContent>
    </Card>
  );
}

/* ---------- Requests sent to me as a mentor ---------- */

function MentorInbox() {
  const qc = useQueryClient();
  const [replying, setReplying] = useState<{ id: string; accept: boolean } | null>(null);
  const [reply, setReply] = useState("");
  const q = useQuery({
    queryKey: ["my-mentor-inbox"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return [];
      const { data, error } = await supabase
        .from("alumni_mentorship_requests")
        .select(
          "id, student_name, topic, message, status, mentor_reply, created_at, alumni!inner(user_id)",
        )
        .eq("alumni.user_id", u.user.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const respond = useMutation({
    mutationFn: async () => {
      if (!replying) return;
      if (replying.accept && reply.trim().length < 5)
        throw new Error("Add a short reply with how the student can reach you.");
      const { error } = await supabase.rpc("respond_mentorship_request", {
        _request_id: replying.id,
        _accept: replying.accept,
        _reply: reply.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Reply sent to the student");
      setReplying(null);
      setReply("");
      qc.invalidateQueries({ queryKey: ["my-mentor-inbox"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const rows = q.data ?? [];
  if (!rows.length) return null;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Students asking for mentoring</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-medium">
                {r.student_name ?? "A student"}
                {r.topic ? ` · ${r.topic}` : ""}
              </div>
              <Badge
                variant={r.status === "pending" ? "secondary" : "outline"}
                className="capitalize"
              >
                {r.status}
              </Badge>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{r.message}</p>
            {r.mentor_reply && <p className="mt-1 text-xs">Your reply: {r.mentor_reply}</p>}
            {r.status === "pending" && (
              <div className="mt-2 flex gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    setReply("");
                    setReplying({ id: r.id, accept: true });
                  }}
                >
                  Accept
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setReply("");
                    setReplying({ id: r.id, accept: false });
                  }}
                >
                  Decline
                </Button>
              </div>
            )}
          </div>
        ))}
      </CardContent>
      <Dialog open={!!replying} onOpenChange={(o) => !o && setReplying(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{replying?.accept ? "Accept and reply" : "Decline politely"}</DialogTitle>
          </DialogHeader>
          <Textarea
            rows={4}
            maxLength={1000}
            placeholder={
              replying?.accept
                ? "e.g. Happy to help! Email me at … or let's chat on LinkedIn."
                : "Optional note for the student"
            }
            value={reply}
            onChange={(e) => setReply(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Only this student sees your reply.
            {replying?.accept
              ? " Accepting also shares your email, phone and LinkedIn with them."
              : ""}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReplying(null)}>
              Cancel
            </Button>
            <Button onClick={() => respond.mutate()} disabled={respond.isPending}>
              Send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/* ---------- Find a mentor (students and alumni) ---------- */

function FindMentor() {
  const qc = useQueryClient();
  const [asking, setAsking] = useState<{ id: string; name: string; topics: string[] } | null>(null);
  const [topic, setTopic] = useState("");
  const [message, setMessage] = useState("");
  const [q, setQ] = useState("");
  const mentors = useQuery({
    queryKey: ["alumni-mentors"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_alumni_mentors");
      if (error) throw error;
      return data ?? [];
    },
  });
  const mine = useQuery({
    queryKey: ["my-mentor-requests"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return [];
      const { data, error } = await supabase
        .from("alumni_mentorship_requests")
        .select("id, alumni_id, topic, status, mentor_reply, mentor_contact, created_at")
        .eq("student_user_id", u.user.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const ask = useMutation({
    mutationFn: async () => {
      if (!asking) return;
      if (message.trim().length < 20)
        throw new Error("Tell the mentor a bit more (at least 20 characters).");
      const { error } = await supabase.rpc("request_alumni_mentor", {
        _alumni_id: asking.id,
        _topic: topic || "",
        _message: message.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Request sent — you'll be notified when they reply");
      setAsking(null);
      setMessage("");
      qc.invalidateQueries({ queryKey: ["my-mentor-requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const close = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("close_mentorship_request", { _request_id: id });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-mentor-requests"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const requests = mine.data ?? [];
  const byMentor = new Map(requests.map((r) => [r.alumni_id, r]));
  const needle = q.trim().toLowerCase();
  const list = (mentors.data ?? []).filter(
    (m) =>
      !needle ||
      [
        m.full_name,
        m.job_title,
        m.employer_name,
        m.industry,
        m.field_of_study,
        m.qualification,
        ...(m.mentor_topics ?? []),
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(needle)),
  );
  const nameOf = (id: string) =>
    (mentors.data ?? []).find((m) => m.id === id)?.full_name ?? "Mentor";

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Users className="h-4 w-4" /> Find an alumni mentor
        </CardTitle>
        <CardDescription>
          Graduates from your university who offered to help current students.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {requests.length > 0 && (
          <div className="space-y-2">
            <div className="text-sm font-medium">My requests</div>
            {requests.map((r) => (
              <div key={r.id} className="rounded-md border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {nameOf(r.alumni_id)}
                    {r.topic ? ` · ${r.topic}` : ""}{" "}
                    <span className="text-xs text-muted-foreground">({fmtDate(r.created_at)})</span>
                  </span>
                  <Badge
                    variant={r.status === "accepted" ? "default" : "outline"}
                    className="capitalize"
                  >
                    {r.status === "pending" ? "Waiting for reply" : r.status}
                  </Badge>
                </div>
                {r.mentor_reply && <p className="mt-1 whitespace-pre-wrap">{r.mentor_reply}</p>}
                {r.status === "accepted" && r.mentor_contact && (
                  <p className="mt-1 text-xs">Contact: {r.mentor_contact}</p>
                )}
                {(r.status === "pending" || r.status === "accepted") && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="mt-1"
                    onClick={() => close.mutate(r.id)}
                  >
                    {r.status === "pending" ? "Cancel request" : "Mark as finished"}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
        <Input
          placeholder="Search by field, job, company or topic…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {mentors.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : !list.length ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No alumni mentors from your university yet. Check back soon — your university is
            inviting graduates.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {list.map((m) => {
              const existing = byMentor.get(m.id);
              const open =
                existing && (existing.status === "pending" || existing.status === "accepted");
              return (
                <div key={m.id} className="flex flex-col rounded-md border p-3 text-sm">
                  <div className="font-medium">{m.full_name}</div>
                  <div className="text-xs text-muted-foreground">
                    {[m.job_title, m.employer_name].filter(Boolean).join(" at ") ||
                      m.industry ||
                      "Graduate"}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {[
                      m.qualification ?? m.field_of_study,
                      m.graduation_year ? `class of ${m.graduation_year}` : null,
                      m.university_name,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                  {m.mentor_bio && <p className="mt-2 line-clamp-3">{m.mentor_bio}</p>}
                  <div className="mt-2 flex flex-wrap gap-1">
                    {(m.mentor_topics ?? []).map((t) => (
                      <Badge key={t} variant="outline">
                        {t}
                      </Badge>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={!!open}
                      onClick={() => {
                        setTopic(m.mentor_topics?.[0] ?? "");
                        setAsking({ id: m.id, name: m.full_name, topics: m.mentor_topics ?? [] });
                      }}
                    >
                      <Send className="mr-1 h-4 w-4" />{" "}
                      {open ? "Request sent" : "Ask for mentoring"}
                    </Button>
                    {m.linkedin_url && (
                      <Button asChild size="sm" variant="outline">
                        <a href={m.linkedin_url} target="_blank" rel="noreferrer">
                          <Linkedin className="mr-1 h-4 w-4" /> LinkedIn
                        </a>
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
      <Dialog open={!!asking} onOpenChange={(o) => !o && setAsking(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ask {asking?.name} for mentoring</DialogTitle>
          </DialogHeader>
          {asking && asking.topics.length > 0 && (
            <Select value={topic} onValueChange={setTopic}>
              <SelectTrigger>
                <SelectValue placeholder="Topic" />
              </SelectTrigger>
              <SelectContent>
                {asking.topics.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Textarea
            rows={5}
            maxLength={1500}
            placeholder="Introduce yourself: what you study, your year, and what you'd like help with."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            The mentor will see your name, email and this message.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAsking(null)}>
              Cancel
            </Button>
            <Button onClick={() => ask.mutate()} disabled={ask.isPending}>
              Send request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/* ---------- Post a job ---------- */

function JobPostCard({ record }: { record: Alumnus }) {
  const qc = useQueryClient();
  const empty = {
    type: "job",
    title: "",
    provider_org: record.employer_name ?? "",
    location: "",
    description: "",
    application_url: "",
    closes_at: "",
  };
  const [f, setF] = useState(empty);
  const posts = useQuery({
    queryKey: ["my-alumni-posts", record.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("opportunities")
        .select("id, title, type, provider_org, is_active, closes_at, created_at")
        .eq("alumni_id", record.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const submit = useMutation({
    mutationFn: async () => {
      if (f.title.trim().length < 3) throw new Error("Add a job title.");
      if (f.provider_org.trim().length < 2) throw new Error("Add the company or organisation.");
      if (f.description.trim().length < 30)
        throw new Error("Describe the role and requirements (at least 30 characters).");
      const url = f.application_url.trim();
      if (url && !/^https?:\/\/\S+\.\S+/i.test(url) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(url)) {
        throw new Error("Apply link must be a web link (https://…) or an email address.");
      }
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Please sign in again.");
      const { error } = await supabase.from("opportunities").insert({
        type: f.type as Database["public"]["Enums"]["opportunity_type"],
        title: f.title.trim(),
        provider_org: f.provider_org.trim(),
        location: f.location.trim() || null,
        description: f.description.trim(),
        application_url: url
          ? url.includes("@") && !url.startsWith("http")
            ? `mailto:${url}`
            : url
          : null,
        closes_at: f.closes_at || null,
        source: "alumni",
        is_active: false,
        posted_by: u.user.id,
        alumni_id: record.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Sent to your university for approval");
      setF(empty);
      qc.invalidateQueries({ queryKey: ["my-alumni-posts", record.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("opportunities").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-alumni-posts", record.id] }),
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Briefcase className="h-4 w-4" /> Post a job for students
        </CardTitle>
        <CardDescription>
          Know of a job, internship or learnership at your workplace? Your university checks it,
          then it appears in students' Nexus matches.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>Type</Label>
            <Select value={f.type} onValueChange={(v) => setF({ ...f, type: v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {OPPORTUNITY_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Job title</Label>
            <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label>Company / organisation</Label>
            <Input
              value={f.provider_org}
              onChange={(e) => setF({ ...f, provider_org: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>Location</Label>
            <Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label>Apply link or email</Label>
            <Input
              value={f.application_url}
              onChange={(e) => setF({ ...f, application_url: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>Closing date</Label>
            <Input
              type="date"
              value={f.closes_at}
              onChange={(e) => setF({ ...f, closes_at: e.target.value })}
            />
          </div>
        </div>
        <Textarea
          rows={4}
          placeholder="What the role involves, who should apply, requirements"
          value={f.description}
          onChange={(e) => setF({ ...f, description: e.target.value })}
        />
        <Button onClick={() => submit.mutate()} disabled={submit.isPending}>
          {submit.isPending ? "Sending…" : "Send for approval"}
        </Button>

        {(posts.data ?? []).length > 0 && (
          <div className="space-y-2 pt-2">
            <div className="text-sm font-medium">My posts</div>
            {(posts.data ?? []).map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2 text-sm"
              >
                <div className="min-w-0">
                  <div className="font-medium">{p.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {opportunityTypeLabel(p.type)} · {p.provider_org}
                    {p.closes_at ? ` · closes ${fmtDate(p.closes_at)}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={p.is_active ? "default" : "secondary"}>
                    {p.is_active ? "Live" : "Waiting for approval"}
                  </Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    title="Delete"
                    onClick={() => confirm("Delete this post?") && remove.mutate(p.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/* ---------- Events & news ---------- */

function EventsCard() {
  const q = useQuery({
    queryKey: ["my-alumni-events"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("alumni_events")
        .select(
          "id, kind, title, body, starts_at, location, link_url, published_at, universities(name)",
        )
        .eq("is_published", true)
        .order("published_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data ?? [];
    },
  });
  const rows = q.data ?? [];
  if (!rows.length) return null;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarDays className="h-4 w-4" /> Alumni events &amp; news
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {rows.map((ev) => (
          <div key={ev.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="capitalize">
                {ev.kind}
              </Badge>
              <span className="text-xs text-muted-foreground">
                {(ev.universities as { name: string } | null)?.name}
              </span>
            </div>
            <div className="mt-1 font-medium">{ev.title}</div>
            {ev.starts_at && (
              <div className="text-xs text-muted-foreground">
                {new Date(ev.starts_at).toLocaleString("en-ZA", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
                {ev.location ? ` · ${ev.location}` : ""}
              </div>
            )}
            {ev.body && <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{ev.body}</p>}
            {ev.link_url && (
              <a
                href={ev.link_url}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-block text-xs text-primary underline"
              >
                More info / RSVP
              </a>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
