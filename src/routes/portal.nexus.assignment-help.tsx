import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { BackButton } from "@/components/back-button";
import {
  CalendarDays,
  HelpCircle,
  ListChecks,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { generateAssignmentHelp, type AssignmentHelpResult } from "@/lib/nexus.functions";

export const Route = createFileRoute("/portal/nexus/assignment-help")({
  head: () => ({
    meta: [
      { title: "Assignment Help — Grow-Link Nexus" },
      {
        name: "description",
        content:
          "Get a structured outline, guiding questions and a marking-rubric checklist for your assignment — your words stay your own.",
      },
      { property: "og:title", content: "Assignment Help — Grow-Link Nexus" },
      {
        property: "og:description",
        content:
          "Plan your assignment with an automatically built outline, key questions and a rubric self-check.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const TYPES = [
  "Essay",
  "Report",
  "Case study",
  "Literature review",
  "Research proposal",
  "Reflection",
  "Presentation",
];

function Page() {
  const run = useServerFn(generateAssignmentHelp);

  const [title, setTitle] = useState("");
  const [module, setModule] = useState("");
  const [assignmentType, setAssignmentType] = useState("Essay");
  const [wordCount, setWordCount] = useState<number | "">(1500);
  const [dueDate, setDueDate] = useState("");
  const [brief, setBrief] = useState("");
  const [rubricNotes, setRubricNotes] = useState("");
  const [result, setResult] = useState<AssignmentHelpResult | null>(null);
  const [ticked, setTicked] = useState<Record<number, boolean>>({});

  const mutation = useMutation({
    mutationFn: async () =>
      run({
        data: {
          title: title.trim() || "Untitled assignment",
          module: module.trim(),
          assignmentType,
          wordCount: typeof wordCount === "number" ? wordCount : undefined,
          dueDate: dueDate || undefined,
          brief: brief.trim(),
          rubricNotes: rubricNotes.trim(),
        },
      }),
    onSuccess: (data) => {
      setResult(data);
      setTicked({});
      toast.success("Your assignment plan is ready");
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Could not build the plan. Try again."),
  });

  const totalWords = result?.outline?.reduce((a, s) => a + (Number(s.wordTarget) || 0), 0) ?? 0;
  const tickedCount = Object.values(ticked).filter(Boolean).length;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6">
      <BackButton />

      <div className="mt-3 mb-5">
        <h1 className="font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl">
          Assignment help
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A safe planning tool: it builds an outline, the questions you need to answer and a marking
          checklist. It will not write the assignment for you.
        </p>
      </div>

      <div className="mb-5 flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p className="text-muted-foreground">
          Academic integrity first — everything below is a scaffold for your own thinking. The
          wording, arguments and sources in your submission must be yours.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Assignment brief</CardTitle>
            <CardDescription>Paste the task as your lecturer gave it to you.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="title">Assignment title</Label>
                <Input
                  id="title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Impact of load shedding on SMEs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="module">Module / subject</Label>
                <Input
                  id="module"
                  value={module}
                  onChange={(e) => setModule(e.target.value)}
                  placeholder="e.g. ECS2601"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="type">Type</Label>
                <select
                  id="type"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={assignmentType}
                  onChange={(e) => setAssignmentType(e.target.value)}
                >
                  {TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="words">Word count</Label>
                <Input
                  id="words"
                  type="number"
                  min={200}
                  value={wordCount}
                  onChange={(e) =>
                    setWordCount(e.target.value === "" ? "" : Number(e.target.value))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="due">Due date</Label>
                <Input
                  id="due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="brief">Task brief</Label>
              <Textarea
                id="brief"
                rows={7}
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
                placeholder="Paste the full question / instructions here…"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rubric">Marking guide notes (optional)</Label>
              <Textarea
                id="rubric"
                rows={3}
                value={rubricNotes}
                onChange={(e) => setRubricNotes(e.target.value)}
                placeholder="Any rubric or marking criteria you were given"
              />
            </div>

            <Button
              className="w-full"
              onClick={() => mutation.mutate()}
              disabled={mutation.isPending}
            >
              {mutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Building your plan…
                </>
              ) : (
                <>
                  <Sparkles className="mr-2 h-4 w-4" /> Build outline & checklist
                </>
              )}
            </Button>

            {mutation.isError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {mutation.error instanceof Error ? mutation.error.message : "Something went wrong."}
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <Button asChild size="sm" variant="outline">
                <Link to="/portal/nexus/study-plan">
                  <CalendarDays className="mr-1.5 h-3.5 w-3.5" /> Study plan
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link to="/portal/nexus/coach" search={{ mode: "academic" }}>
                  <HelpCircle className="mr-1.5 h-3.5 w-3.5" /> Ask the coach
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-5">
          {!result && !mutation.isPending && (
            <Card className="border-dashed">
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                Your outline, key questions and rubric checklist will appear here.
              </CardContent>
            </Card>
          )}

          {result && (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">What the task is asking</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <p className="text-muted-foreground">{result.understanding}</p>
                  {result.approach?.length > 0 && (
                    <>
                      <Separator />
                      <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
                        {result.approach.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ol>
                    </>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex-row items-center justify-between space-y-0">
                  <div>
                    <CardTitle className="text-base">Suggested outline</CardTitle>
                    <CardDescription>
                      Structure only — write every sentence yourself.
                    </CardDescription>
                  </div>
                  {totalWords > 0 && <Badge variant="secondary">~{totalWords} words</Badge>}
                </CardHeader>
                <CardContent className="space-y-4">
                  {result.outline?.map((s, i) => (
                    <div key={i} className="rounded-lg border p-3">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-sm font-semibold">{s.heading}</h3>
                        {s.wordTarget ? (
                          <Badge variant="outline" className="shrink-0">
                            ~{s.wordTarget} w
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{s.purpose}</p>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                        {s.prompts?.map((p, j) => (
                          <li key={j}>{p}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <HelpCircle className="h-4 w-4" /> Key questions to answer
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
                    {result.keyQuestions?.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </CardContent>
              </Card>

              {result.researchPrompts?.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Search className="h-4 w-4" /> Where to research
                    </CardTitle>
                    <CardDescription>
                      Find and cite real sources yourself — never cite anything you haven't read.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
                      {result.researchPrompts.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader className="flex-row items-center justify-between space-y-0">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <ListChecks className="h-4 w-4" /> Marking rubric checklist
                    </CardTitle>
                    <CardDescription>Tick these off before you submit.</CardDescription>
                  </div>
                  <Badge variant="secondary">
                    {tickedCount}/{result.rubric?.length ?? 0}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3">
                  {result.rubric?.map((item, i) => (
                    <label
                      key={i}
                      className="flex cursor-pointer items-start gap-3 rounded-lg border p-3"
                    >
                      <Checkbox
                        checked={!!ticked[i]}
                        onCheckedChange={(v) => setTicked((p) => ({ ...p, [i]: v === true }))}
                        className="mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                          {item.criterion}
                          {item.weightHint ? (
                            <Badge variant="outline">{item.weightHint}</Badge>
                          ) : null}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {item.check}
                        </span>
                      </span>
                    </label>
                  ))}
                </CardContent>
              </Card>

              {result.integrityNote && (
                <div className="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{result.integrityNote}</span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
