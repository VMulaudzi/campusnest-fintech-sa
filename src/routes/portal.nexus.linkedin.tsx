import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Copy, ExternalLink, Linkedin, Sparkles, User } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { generateLinkedInProfile, type LinkedInProfileResult } from "@/lib/nexus.functions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/portal/nexus/linkedin")({
  head: () => ({
    meta: [
      { title: "LinkedIn profile builder — Grow-Link Nexus" },
      {
        name: "description",
        content:
          "Create a strong LinkedIn profile step by step, with a headline, About section and skills written from your own details.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const SETUP_STEPS: Array<{ title: string; body: string }> = [
  {
    title: "Create your free account",
    body: "Go to linkedin.com/signup and sign up with a personal email you will keep after graduating — not your student email.",
  },
  {
    title: "Add a professional photo",
    body: "Head-and-shoulders, plain background, good light, smiling. A phone photo against a wall is fine.",
  },
  {
    title: "Add a background banner",
    body: "Use a simple image related to your field — a classroom, workshop, campus or city skyline.",
  },
  {
    title: "Paste your headline and About",
    body: "Use the drafts below. Edit anything in [square brackets] with your real details.",
  },
  {
    title: "Add experience and education",
    body: "Include part-time work, tutoring, teaching practice, practicals, trade workshops, volunteering and residence leadership.",
  },
  {
    title: "Add skills and certificates",
    body: "Add your top skills, then ask classmates, lecturers or supervisors to endorse them.",
  },
  {
    title: "Set your custom URL",
    body: "On your profile, click “Edit public profile & URL” and use the suggested handle below.",
  },
  {
    title: "Turn on “Open to work”",
    body: "Choose recruiters only if you are still employed, and list the job titles suggested below.",
  },
  {
    title: "Connect and post",
    body: "Connect with 50+ people you know, follow employers in your field, and share one post about a project or milestone.",
  },
];

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={!text}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          toast.error("Could not copy — select the text and copy it manually.");
        }
      }}
    >
      {done ? <Check className="mr-1 h-3.5 w-3.5" /> : <Copy className="mr-1 h-3.5 w-3.5" />}
      {done ? "Copied" : label}
    </Button>
  );
}

function Section({
  title,
  copyText,
  children,
}: {
  title: string;
  copyText: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
        <CopyButton text={copyText} />
      </CardHeader>
      <CardContent className="text-sm">{children}</CardContent>
    </Card>
  );
}

function Page() {
  const qc = useQueryClient();
  const generate = useServerFn(generateLinkedInProfile);
  const [targetRole, setTargetRole] = useState("");
  const [experience, setExperience] = useState("");
  const [achievements, setAchievements] = useState("");
  const [tone, setTone] = useState<"professional" | "friendly">("professional");
  const [result, setResult] = useState<LinkedInProfileResult | null>(null);
  const [linkedinUrl, setLinkedinUrl] = useState("");

  const { data: profile } = useQuery({
    queryKey: ["nexus-profile-edit"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      const { data } = await supabase
        .from("student_profiles")
        .select("*")
        .eq("user_id", u.user.id)
        .maybeSingle();
      return data;
    },
  });

  useEffect(() => {
    if (profile?.linkedin_url) setLinkedinUrl(profile.linkedin_url);
  }, [profile?.linkedin_url]);

  const run = useMutation({
    mutationFn: async () =>
      await generate({ data: { targetRole, experience, achievements, tone } }),
    onSuccess: (r) => {
      setResult(r);
      toast.success("Your LinkedIn drafts are ready");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveUrl = useMutation({
    mutationFn: async () => {
      const url = linkedinUrl.trim();
      if (
        url &&
        !/^(https?:\/\/)?([a-z]{2,3}\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%]+\/?$/i.test(url)
      ) {
        throw new Error(
          "That doesn't look like a LinkedIn profile link (linkedin.com/in/your-name).",
        );
      }
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const normalised = url ? (url.startsWith("http") ? url : `https://${url}`) : null;
      const { error } = await supabase
        .from("student_profiles")
        .upsert({ user_id: u.user.id, linkedin_url: normalised }, { onConflict: "user_id" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("LinkedIn link saved to your Nexus profile");
      qc.invalidateQueries({ queryKey: ["nexus-profile-edit"] });
      qc.invalidateQueries({ queryKey: ["my-nexus-profile"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const experienceText = (result?.experience ?? [])
    .map((e) => `${e.title} — ${e.organisation}\n${e.bullets.map((b) => `• ${b}`).join("\n")}`)
    .join("\n\n");

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl">
          <Linkedin className="h-6 w-6 shrink-0 text-violet" /> LinkedIn profile builder
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Employers check LinkedIn before they call. We’ll help you set it up and write each section
          from your own details — for any field, from teaching and social work to law, nursing and
          the trades.
        </p>
      </div>

      {!profile?.qualification && (
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="p-4 text-sm">
            Tip: fill in your{" "}
            <Link to="/portal/nexus/profile" className="font-medium underline">
              student profile
            </Link>{" "}
            first — your qualification, skills and interests make the drafts much better.
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Step 1 — Set up your account</CardTitle>
          <CardDescription>
            Nine quick steps. Most students finish in under 30 minutes.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ol className="grid gap-3 sm:grid-cols-2">
            {SETUP_STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-3 rounded-lg border border-border/70 p-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-soft text-xs font-semibold text-violet-soft-foreground">
                  {i + 1}
                </span>
                <div>
                  <p className="text-sm font-medium">{s.title}</p>
                  <p className="text-xs text-muted-foreground">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <Button asChild variant="outline">
            <a href="https://www.linkedin.com/signup" target="_blank" rel="noopener noreferrer">
              Open LinkedIn sign-up <ExternalLink className="ml-1 h-3.5 w-3.5" />
            </a>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Step 2 — Tell us a bit more</CardTitle>
          <CardDescription>
            We only use what you write here and in your profile. Nothing is made up — gaps are
            marked in [square brackets] for you to fill in.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div>
            <Label className="text-xs">Job or path you’re aiming for</Label>
            <Input
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              placeholder="Foundation Phase teacher, social worker, candidate attorney, electrician apprentice…"
            />
          </div>
          <div>
            <Label className="text-xs">Experience (any kind counts)</Label>
            <Textarea
              rows={4}
              value={experience}
              onChange={(e) => setExperience(e.target.value)}
              placeholder="e.g. Teaching practice at Thohoyandou Primary, Grade 3, 6 weeks. Weekend tutor for maths. Student rep at my residence since 2025. Part-time cashier at Spar."
            />
          </div>
          <div>
            <Label className="text-xs">Achievements, projects or certificates</Label>
            <Textarea
              rows={3}
              value={achievements}
              onChange={(e) => setAchievements(e.target.value)}
              placeholder="e.g. Dean's list 2025, trade test passed, first-aid level 1, community food-drive organiser."
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Tone</span>
            <div role="group" aria-label="Tone" className="inline-flex rounded-lg border p-1">
              <Button
                size="sm"
                variant={tone === "professional" ? "default" : "ghost"}
                aria-pressed={tone === "professional"}
                onClick={() => setTone("professional")}
              >
                Professional
              </Button>
              <Button
                size="sm"
                variant={tone === "friendly" ? "default" : "ghost"}
                aria-pressed={tone === "friendly"}
                onClick={() => setTone("friendly")}
              >
                Friendly
              </Button>
            </div>
          </div>
          <div>
            <Button onClick={() => run.mutate()} disabled={run.isPending}>
              <Sparkles className="mr-1 h-4 w-4" />{" "}
              {run.isPending
                ? "Writing your profile…"
                : result
                  ? "Write it again"
                  : "Write my LinkedIn profile"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {result && (
        <div className="space-y-4">
          <h2 className="font-serif text-lg font-semibold">
            Step 3 — Copy each section into LinkedIn
          </h2>

          <Section title="Headline" copyText={result.headline}>
            <p className="font-medium">{result.headline}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {result.headline.length}/220 characters
            </p>
          </Section>

          <Section title="About" copyText={result.about}>
            <p className="whitespace-pre-wrap">{result.about}</p>
          </Section>

          {result.experience.length > 0 && (
            <Section title="Experience" copyText={experienceText}>
              <div className="space-y-3">
                {result.experience.map((e, i) => (
                  <div key={i}>
                    <p className="font-medium">{e.title}</p>
                    <p className="text-xs text-muted-foreground">{e.organisation}</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5">
                      {e.bullets.map((b, j) => (
                        <li key={j}>{b}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section
            title="Education"
            copyText={[
              result.education.school,
              result.education.qualification,
              result.education.details,
            ]
              .filter(Boolean)
              .join("\n")}
          >
            <p className="font-medium">{result.education.qualification}</p>
            <p className="text-xs text-muted-foreground">{result.education.school}</p>
            {result.education.details && (
              <p className="mt-1 whitespace-pre-wrap">{result.education.details}</p>
            )}
          </Section>

          <Section title="Skills" copyText={result.skills.join(", ")}>
            <div className="flex flex-wrap gap-2">
              {result.skills.map((s) => (
                <Badge key={s} variant="secondary">
                  {s}
                </Badge>
              ))}
            </div>
          </Section>

          <div className="grid gap-4 sm:grid-cols-2">
            <Section title="Certificates worth adding" copyText={result.certifications.join("\n")}>
              <ul className="list-disc space-y-0.5 pl-5">
                {result.certifications.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </Section>
            <Section
              title="Pin to your Featured section"
              copyText={result.featuredIdeas.join("\n")}
            >
              <ul className="list-disc space-y-0.5 pl-5">
                {result.featuredIdeas.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </Section>
            <Section title="“Open to work” job titles" copyText={result.openToWork.join(", ")}>
              <div className="flex flex-wrap gap-2">
                {result.openToWork.map((c) => (
                  <Badge key={c} variant="outline">
                    {c}
                  </Badge>
                ))}
              </div>
            </Section>
            <Section title="Custom profile link" copyText={result.customUrl}>
              <p className="font-mono text-xs break-all">{result.customUrl}</p>
            </Section>
          </div>

          <Section title="Grow your network" copyText={result.networking.join("\n")}>
            <ul className="list-disc space-y-0.5 pl-5">
              {result.networking.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </Section>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <User className="h-4 w-4" /> Step 4 — Link it to Nexus
          </CardTitle>
          <CardDescription>
            Once your profile is live, paste its link here so employers in Nexus can find it.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={linkedinUrl}
            onChange={(e) => setLinkedinUrl(e.target.value)}
            placeholder="https://www.linkedin.com/in/your-name"
            aria-label="Your LinkedIn profile link"
          />
          <Button onClick={() => saveUrl.mutate()} disabled={saveUrl.isPending}>
            {saveUrl.isPending ? "Saving…" : "Save link"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
