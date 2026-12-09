import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import { supabase as browserSupabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { MATCH_MIN_SCORE, isOpportunityExpired, stillOpenFilter } from "@/lib/nexus-match";
import {
  assistanceLabel,
  careerFieldLabel,
  cleanAssistanceChoices,
  pickListingsPerCategory,
  typesForAssistance,
} from "@/lib/nexus-fields";
import { chatWithBedrock } from "@/server/ai/bedrock.server";

// The generated auth middleware reads the request through AsyncLocalStorage.
// Preview workers can lose that store during a long AI call, even though the
// server-function middleware already carries the authenticated headers. Keep
// this planner on the request-independent path and validate the same token.
const requirePlannerAuth = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    const { data } = await browserSupabase.auth.getSession();
    return next({ sendContext: { plannerToken: data.session?.access_token ?? null } });
  })
  .server(async ({ next, context }) => {
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("The planning service is not configured.");

    const token = (context as { plannerToken?: unknown } | undefined)?.plannerToken;
    if (typeof token !== "string" || token.split(".").length !== 3) {
      throw new Error("Please sign in again to build your plan.");
    }

    const supabase = createClient<Database>(url, key, {
      global: { headers: { Authorization: `Bearer ${token}`, apikey: key } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.auth.getClaims(token);
    const userId = data?.claims?.sub;
    if (error || !userId) throw new Error("Please sign in again to build your plan.");

    return next({ context: { supabase, userId, claims: data.claims } });
  });

async function callAI(system: string, user: string): Promise<string> {
  try {
    return await chatWithBedrock({ system, messages: [{ role: "user", content: user }] });
  } catch (err) {
    console.error("nexus AI request failed", err);
    throw new Error("The planning service could not be reached. Please try again.");
  }
}

function parseAIJSON<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  const jsonStr = first >= 0 && last > first ? cleaned.slice(first, last + 1) : cleaned;
  return JSON.parse(jsonStr) as T;
}

async function callAIJSON<T>(system: string, user: string): Promise<T> {
  const prompt = system + "\nReturn ONLY minified JSON. No markdown, no code fences, no prose.";
  let lastError: unknown;
  // A truncated or fenced reply used to surface as a bare "Something went wrong",
  // so retry once before giving up.
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await callAI(prompt, user);
    try {
      return parseAIJSON<T>(raw);
    } catch (err) {
      lastError = err;
      console.error("nexus AI returned unusable JSON", raw.slice(0, 500));
    }
  }
  console.error("nexus AI JSON parse failed", lastError);
  throw new Error("The planning service returned an incomplete answer. Please try again.");
}

// Compute (or recompute) match scores for the signed-in student against all active opportunities.
export const computeMyMatches = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: profile } = await supabase
      .from("student_profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (!profile) return { computed: 0, message: "Complete your profile first." };

    // When the student has chosen what they want help with, score listings from
    // every chosen category (so jobs are not crowded out by bursaries).
    const wantedHelp = cleanAssistanceChoices(profile.assistance_types ?? []);
    let opps: Array<{
      id: string;
      type: string;
      title: string;
      provider_org: string;
      sector: string | null;
      description: string | null;
      eligibility: unknown;
      province: string | null;
      closes_at: string | null;
    }> | null;
    if (wantedHelp.length) {
      const { data } = await supabase
        .from("opportunities")
        .select(
          "id, type, title, provider_org, sector, description, eligibility, province, closes_at",
        )
        .eq("is_active", true)
        .in("type", typesForAssistance(wantedHelp) as never)
        .or(stillOpenFilter())
        .order("closes_at", { ascending: true, nullsFirst: false })
        .limit(400);
      opps = pickListingsPerCategory(
        data ?? [],
        wantedHelp,
        Math.max(15, Math.floor(72 / wantedHelp.length)),
      );
    } else {
      const { data } = await supabase
        .from("opportunities")
        .select(
          "id, type, title, provider_org, sector, description, eligibility, province, closes_at",
        )
        .eq("is_active", true)
        .or(stillOpenFilter())
        .limit(50);
      opps = data;
    }
    if (!opps || opps.length === 0) return { computed: 0, message: "No opportunities yet." };

    const profileSummary = {
      qualification: profile.qualification,
      field_of_study: profile.field_of_study,
      year_of_study: profile.year_of_study,
      expected_graduation_year: profile.expected_graduation_year,
      province: profile.province,
      skills: profile.skills,
      career_interests: profile.career_interests,
      // Ranked: first entry is the student's 1st choice discipline.
      ranked_discipline_choices: (profile.discipline_choices ?? []).map(careerFieldLabel),
      wants_help_with: wantedHelp.map(assistanceLabel),
      graduated: profile.graduated,
    };

    // Score in parallel batches instead of one request per opportunity —
    // fifty sequential calls never finished inside the request timeout, which
    // is why students ended up with no matches at all.
    const CHUNK = 12;
    const chunks: (typeof opps)[] = [];
    for (let i = 0; i < opps.length; i += CHUNK) chunks.push(opps.slice(i, i + CHUNK));

    const scored: Array<{ id: string; score: number; reason: string }> = [];
    await Promise.all(
      chunks.map(async (chunk) => {
        try {
          const result = await callAIJSON<{
            matches?: Array<{ id: string; score: number; reason: string }>;
          }>(
            'You are an eligibility matching engine for South African students and graduates in every field — professions such as teaching, social work, law, nursing and public service, as well as technical and vocational paths (TVET, NCV/NATED N1-N6, artisan trades, apprenticeships). Treat TVET and occupational qualifications as fully valid. The ranked_discipline_choices list is in order of preference: score opportunities in the 1st choice highest, then the 2nd, then the 3rd and beyond, while still rewarding genuine fit elsewhere. wants_help_with lists the kinds of opportunity the student asked for (for example bursaries, internships, jobs, graduate programmes); judge each listing on how well the student fits it within its own kind, so every requested kind gets fair scores. Given a student profile and a list of opportunities, score every opportunity. Return ONLY {"matches":[{"id":"<opportunity id exactly as given>","score":0-100 integer,"reason":"one sentence"}]} with one entry per opportunity.',
            JSON.stringify({ student: profileSummary, opportunities: chunk }),
          );
          for (const m of result.matches ?? []) {
            if (!m?.id || !chunk.some((o) => o.id === m.id)) continue;
            scored.push({
              id: m.id,
              score: Math.max(0, Math.min(100, Math.round(Number(m.score) || 0))),
              reason: String(m.reason ?? "").slice(0, 500),
            });
          }
        } catch (err) {
          console.error("match batch failed", err);
        }
      }),
    );

    if (scored.length > 0) {
      const now = new Date().toISOString();
      const { error: upsertError } = await supabase.from("opportunity_matches").upsert(
        scored.map((m) => ({
          user_id: userId,
          opportunity_id: m.id,
          score: m.score,
          reason: m.reason,
          matched_at: now,
        })),
        { onConflict: "user_id,opportunity_id" },
      );
      if (upsertError) throw new Error(upsertError.message);

      const strong = scored.filter((m) => m.score >= MATCH_MIN_SCORE);
      if (strong.length > 0) {
        await supabase.from("opportunity_notifications").insert(
          strong.map((m) => {
            const opp = opps.find((o) => o.id === m.id);
            return {
              user_id: userId,
              opportunity_id: m.id,
              kind: "new_match",
              message: `New ${m.score}% match: ${opp?.title ?? "Opportunity"} (${opp?.provider_org ?? ""})`,
            };
          }),
        );
      }
    }

    return { computed: scored.length, total: opps.length };
  });

export const explainEligibility = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((d: { opportunityId: string }) => d)
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: opp } = await supabase
      .from("opportunities")
      .select("*")
      .eq("id", data.opportunityId)
      .single();
    if (!opp) throw new Error("Opportunity not found");
    const text = await callAI(
      "You are a friendly student advisor. Explain the eligibility for this opportunity in plain English (bullet list), and list a checklist of documents typically required. Keep it under 200 words.",
      JSON.stringify({
        title: opp.title,
        provider: opp.provider_org,
        type: opp.type,
        description: opp.description,
        eligibility: opp.eligibility,
        documents_required: opp.documents_required,
        closes_at: opp.closes_at,
      }),
    );
    return { explanation: text };
  });

export const dailyRecommendation = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const strongMatches = async (min: number) => {
      const { data, error } = await supabase
        .from("opportunity_matches")
        .select(
          "score, reason, opportunity:opportunities!inner(title, provider_org, type, closes_at, is_active)",
        )
        // The filter must reference the embedded alias ("opportunity"), not the
        // table name — PostgREST 400s otherwise and the briefing never renders.
        .eq("opportunity.is_active", true)
        .eq("user_id", userId)
        .gte("score", min)
        .order("score", { ascending: false })
        .limit(40);
      if (error) throw new Error(error.message);
      // Skip listings whose closing date has passed.
      return (data ?? [])
        .filter(
          (m) =>
            !isOpportunityExpired(
              (m.opportunity as { closes_at?: string | null } | null)?.closes_at,
            ),
        )
        .slice(0, 6);
    };

    let matches = await strongMatches(MATCH_MIN_SCORE);
    let belowThreshold = false;

    // Students whose matches have never been calculated used to get a dead-end
    // message. Fall back to their closest matches, and then to the soonest
    // closing opportunities, so the briefing always says something useful.
    if (matches.length === 0) {
      matches = await strongMatches(0);
      belowThreshold = matches.length > 0;
    }

    let fallbackOpportunities: unknown[] = [];
    if (matches.length === 0) {
      const { data: opps } = await supabase
        .from("opportunities")
        .select("title, provider_org, type, closes_at")
        .eq("is_active", true)
        .or(stillOpenFilter())
        .order("closes_at", { ascending: true, nullsFirst: false })
        .limit(6);
      fallbackOpportunities = opps ?? [];
      if (fallbackOpportunities.length === 0)
        return {
          text: "There are no open opportunities listed right now. Check back soon — new bursaries, internships and graduate roles are added every week.",
        };
    }

    const { data: profile } = await supabase
      .from("student_profiles")
      .select("full_name")
      .eq("user_id", userId)
      .maybeSingle();
    const text = await callAI(
      "You are Grow-Link's career assistant. Greet the student by first name if provided, summarise the opportunities in a warm, encouraging tone, flag anything closing within 7 days as a priority alert, and offer to help with applications. " +
        "If belowThreshold is true, say plainly that nothing is a strong match yet and that completing their profile will sharpen the matching. " +
        "If fallbackOpportunities are given instead of matches, explain that these are simply the opportunities closing soonest because their matches have not been calculated yet, and tell them to tap Recompute matches. Keep under 150 words.",
      JSON.stringify({
        name: profile?.full_name,
        matches,
        belowThreshold,
        fallbackOpportunities,
        matchThreshold: MATCH_MIN_SCORE,
      }),
    );
    return { text };
  });

export const coachReply = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(
    (d: { conversationId: string; message: string; mode?: "career" | "academic" }) => d,
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // Verify ownership
    const { data: conv } = await supabase
      .from("coach_conversations")
      .select("id, user_id")
      .eq("id", data.conversationId)
      .single();
    if (!conv || conv.user_id !== userId) throw new Error("Conversation not found");

    const mode = data.mode === "academic" ? "academic" : "career";

    // Store user message, tagged with the mode it was asked in
    await supabase.from("coach_messages").insert({
      conversation_id: data.conversationId,
      user_id: userId,
      role: "user",
      content: data.message,
      mode,
    });

    // Load history + profile
    const [{ data: history }, { data: profile }] = await Promise.all([
      supabase
        .from("coach_messages")
        .select("role, content, mode")
        .eq("conversation_id", data.conversationId)
        .order("created_at", { ascending: true })
        .limit(40),
      supabase.from("student_profiles").select("*").eq("user_id", userId).maybeSingle(),
    ]);

    const focus =
      mode === "academic"
        ? `FOCUS MODE: ACADEMIC SUPPORT. Prioritise academic help and keep answers centred on studying, coursework and academic progression. Only touch on careers if the student explicitly asks.`
        : `FOCUS MODE: CAREER COACHING. Prioritise employability: CVs, cover letters, interviews, LinkedIn, career pathways and skills. Only go deep on academics if the student explicitly asks.`;

    const system = `You are Grow-Link Nexus Career & Academic Coach.

You help students in two areas:
1. CAREER: CV review, cover letters, interview prep (including mock interviews), LinkedIn optimisation, career pathway advice, and skills development.
2. ACADEMIC SUPPORT: study skills and time management, exam and test preparation, note-taking and revision techniques, assignment planning and structure, referencing and avoiding plagiarism, understanding difficult concepts (explain step by step with worked examples), module and subject selection, dealing with academic exclusion or at-risk warnings, applying for supplementary exams or deferrals, and where to get tutoring or wellbeing support at their institution.

${focus}

Guidelines: never write an assignment for the student — coach them to produce their own work, and say so plainly if asked. Break explanations into clear steps, suggest a realistic study plan when relevant, and always end with one concrete next action. Be warm, specific, and actionable. Use markdown formatting. ${profile ? `Student profile: ${JSON.stringify({ qualification: profile.qualification, field: profile.field_of_study, year: profile.year_of_study, skills: profile.skills, interests: profile.career_interests, province: profile.province })}` : ""}`;

    let reply: string;
    try {
      reply = await chatWithBedrock({
        system,
        messages: [
          // Each turn carries the mode it was asked in so the model keeps earlier
          // context straight when the student switches between modes.
          ...(history ?? []).map((m) => ({
            role: m.role as "user" | "assistant",
            content:
              m.role === "user"
                ? `[mode: ${m.mode === "academic" ? "academic support" : "career coaching"}] ${m.content}`
                : m.content,
          })),
        ],
      });
    } catch (e) {
      throw new Error(`Coach service failed: ${(e as Error).message}`);
    }
    reply = reply || "I couldn't generate a response — please try again.";

    await supabase.from("coach_messages").insert({
      conversation_id: data.conversationId,
      user_id: userId,
      role: "assistant",
      content: reply,
      mode,
    });

    // Bump conversation
    await supabase
      .from("coach_conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", data.conversationId);
    return { reply };
  });

// ---------------------------------------------------------------------------
// Study plan generator: builds a weekly schedule from exams, deadlines and the
// student's available study hours per day.
// ---------------------------------------------------------------------------

export type StudyExam = { subject: string; date: string; confidence?: string };
export type StudyDeadline = { title: string; subject?: string; date: string };
export type StudyAvailability = Record<string, number>;

export type StudyPlanBlock = {
  start: string;
  end: string;
  subject: string;
  focus: string;
  type: string;
};
export type StudyPlanDay = {
  day: string;
  date: string;
  totalHours: number;
  blocks: StudyPlanBlock[];
};
export type StudyPlanResult = {
  summary: string;
  priorities: string[];
  days: StudyPlanDay[];
  tips: string[];
};

export const generateStudyPlan = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(
    (d: {
      title: string;
      weekStart: string;
      exams: StudyExam[];
      deadlines: StudyDeadline[];
      availability: StudyAvailability;
      notes?: string;
    }) => d,
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const totalHours = Object.values(data.availability ?? {}).reduce(
      (a, b) => a + (Number(b) || 0),
      0,
    );
    if (totalHours <= 0) throw new Error("Add at least one hour of available study time.");
    if ((data.exams?.length ?? 0) === 0 && (data.deadlines?.length ?? 0) === 0) {
      throw new Error("Add at least one exam or deadline.");
    }

    const { data: profile } = await supabase
      .from("student_profiles")
      .select("full_name, qualification, field_of_study, year_of_study")
      .eq("user_id", userId)
      .maybeSingle();

    const plan = await callAIJSON<StudyPlanResult>(
      `You are an academic study planner for South African university students.
Build a realistic ONE WEEK study schedule starting on the given week start date (Monday-Sunday).
Rules:
- Never schedule more hours on a day than the student's stated availability for that day.
- Weight time towards exams that are soonest and subjects the student is least confident in, but protect time for assignment deadlines that fall inside or just after the week.
- Use focused blocks of 45-90 minutes with short breaks implied; vary the activity type (e.g. "revision", "past papers", "assignment", "reading", "practice", "review").
- Times must be 24h "HH:MM" strings and blocks must not overlap on the same day.
- Include every day of the week; days with zero availability get an empty blocks array and totalHours 0.
JSON shape:
{"summary":"1-2 sentences","priorities":["..."],"days":[{"day":"Monday","date":"YYYY-MM-DD","totalHours":3,"blocks":[{"start":"17:00","end":"18:30","subject":"...","focus":"...","type":"revision"}]}],"tips":["..."]}`,
      JSON.stringify({
        student: profile ?? undefined,
        weekStart: data.weekStart,
        availabilityHoursPerDay: data.availability,
        exams: data.exams,
        deadlines: data.deadlines,
        notes: data.notes || undefined,
      }),
    );

    const { data: saved, error } = await supabase
      .from("study_plans")
      .insert({
        user_id: userId,
        title: data.title || `Study plan — week of ${data.weekStart}`,
        exams: data.exams as never,
        deadlines: data.deadlines as never,
        availability: { weekStart: data.weekStart, hours: data.availability } as never,
        notes: data.notes ?? null,
        plan: plan as never,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    return { id: saved.id as string, plan };
  });

// ---------------------------------------------------------------------------
// Safe assignment help: outline + guiding questions + rubric checklist.
// Deliberately never drafts the student's prose for them.
// ---------------------------------------------------------------------------

export type AssignmentOutlineSection = {
  heading: string;
  purpose: string;
  wordTarget: number;
  prompts: string[];
};

export type AssignmentRubricItem = { criterion: string; check: string; weightHint: string };

export type AssignmentHelpResult = {
  understanding: string;
  approach: string[];
  outline: AssignmentOutlineSection[];
  keyQuestions: string[];
  researchPrompts: string[];
  rubric: AssignmentRubricItem[];
  integrityNote: string;
};

export const generateAssignmentHelp = createServerFn({ method: "POST" })
  .middleware([requirePlannerAuth])
  .inputValidator(
    (d: {
      title: string;
      module?: string;
      brief: string;
      assignmentType?: string;
      wordCount?: number;
      dueDate?: string;
      rubricNotes?: string;
    }) => d,
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!data.brief || data.brief.trim().length < 20) {
      throw new Error("Paste at least a sentence or two of the assignment brief.");
    }

    const { data: profile } = await supabase
      .from("student_profiles")
      .select("qualification, field_of_study, year_of_study")
      .eq("user_id", userId)
      .maybeSingle();

    const result = await callAIJSON<AssignmentHelpResult>(
      `You are an academic writing coach for South African university students.
ACADEMIC INTEGRITY IS NON-NEGOTIABLE: never write the assignment, never produce paragraphs, sentences or phrasing the student could paste into their submission, never invent sources or quotes. You only scaffold the student's own thinking.
Produce:
- "understanding": one short paragraph restating what the task is actually asking (command words, scope, deliverable).
- "approach": 4-6 ordered steps for tackling it (planning, research, drafting, referencing, review).
- "outline": sections with a heading, its purpose, a rough word target that adds up to about the stated word count, and 2-4 short prompts (questions or bullets) telling the student what to cover — prompts must be instructions to the student, NOT written content.
- "keyQuestions": 5-8 probing questions the student should be able to answer before submitting.
- "researchPrompts": 4-6 search phrases or source types to look for (no fabricated citations).
- "rubric": 5-8 marking-criteria checklist items with a criterion, a self-check the student can tick, and a rough weight hint (e.g. "~20%").
- "integrityNote": one sentence reminding them this is a scaffold, and their words and sources must be their own.
JSON shape: {"understanding":"...","approach":["..."],"outline":[{"heading":"...","purpose":"...","wordTarget":300,"prompts":["..."]}],"keyQuestions":["..."],"researchPrompts":["..."],"rubric":[{"criterion":"...","check":"...","weightHint":"~20%"}],"integrityNote":"..."}`,
      JSON.stringify({
        student: profile ?? undefined,
        title: data.title,
        module: data.module || undefined,
        assignmentType: data.assignmentType || undefined,
        wordCount: data.wordCount || undefined,
        dueDate: data.dueDate || undefined,
        brief: data.brief.slice(0, 6000),
        markingGuideNotes: data.rubricNotes?.slice(0, 2000) || undefined,
      }),
    );

    // The model occasionally returns a string where a list is expected, which
    // used to crash the page with a bare "Something went wrong". Normalise the
    // shape so the plan always renders.
    const toList = (v: unknown): string[] =>
      Array.isArray(v)
        ? v.map((x) => String(x)).filter(Boolean)
        : typeof v === "string" && v.trim()
          ? [v.trim()]
          : [];
    const r = (result ?? {}) as Partial<AssignmentHelpResult>;

    return {
      understanding: typeof r.understanding === "string" ? r.understanding : "",
      approach: toList(r.approach),
      outline: (Array.isArray(r.outline) ? r.outline : []).map((s) => ({
        heading: String((s as AssignmentOutlineSection)?.heading ?? ""),
        purpose: String((s as AssignmentOutlineSection)?.purpose ?? ""),
        wordTarget: Number((s as AssignmentOutlineSection)?.wordTarget) || 0,
        prompts: toList((s as AssignmentOutlineSection)?.prompts),
      })),
      keyQuestions: toList(r.keyQuestions),
      researchPrompts: toList(r.researchPrompts),
      rubric: (Array.isArray(r.rubric) ? r.rubric : []).map((i) => ({
        criterion: String((i as AssignmentRubricItem)?.criterion ?? ""),
        check: String((i as AssignmentRubricItem)?.check ?? ""),
        weightHint: String((i as AssignmentRubricItem)?.weightHint ?? ""),
      })),
      integrityNote: typeof r.integrityNote === "string" ? r.integrityNote : "",
    } satisfies AssignmentHelpResult;
  });

// ---------------------------------------------------------------------------
// LinkedIn profile builder: drafts the sections of a student's LinkedIn
// profile from their own Nexus profile. Never invents experience.
// ---------------------------------------------------------------------------

export type LinkedInExperience = { title: string; organisation: string; bullets: string[] };

export type LinkedInProfileResult = {
  headline: string;
  about: string;
  experience: LinkedInExperience[];
  education: { school: string; qualification: string; details: string };
  skills: string[];
  certifications: string[];
  featuredIdeas: string[];
  customUrl: string;
  openToWork: string[];
  networking: string[];
};

export const generateLinkedInProfile = createServerFn({ method: "POST" })
  .middleware([requirePlannerAuth])
  .inputValidator(
    (d: {
      targetRole?: string;
      experience?: string;
      achievements?: string;
      tone?: "professional" | "friendly";
    }) => ({
      targetRole: String(d?.targetRole ?? "").slice(0, 200),
      experience: String(d?.experience ?? "").slice(0, 4000),
      achievements: String(d?.achievements ?? "").slice(0, 2000),
      tone: d?.tone === "friendly" ? ("friendly" as const) : ("professional" as const),
    }),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: profile } = await supabase
      .from("student_profiles")
      .select(
        "full_name, qualification, field_of_study, year_of_study, expected_graduation_year, province, skills, career_interests, bio, graduated",
      )
      .eq("user_id", userId)
      .maybeSingle();
    if (!profile?.qualification && !profile?.field_of_study && !data.experience) {
      throw new Error(
        "Add your qualification in My profile, or describe your experience below, so we have something to work from.",
      );
    }

    const result = await callAIJSON<LinkedInProfileResult>(
      `You help South African students and graduates in ANY field — teaching, social work, law, nursing, public service, business, ICT, engineering, and technical/vocational trades (TVET, NCV, N1-N6, artisans) — build a strong LinkedIn profile.
HONESTY RULE: use only facts the student supplied. Never invent employers, jobs, dates, grades, awards or certificates. Where something is missing, write a short placeholder in square brackets such as [add your institution] so the student fills it in. Part-time work, tutoring, church or community work, residence leadership (e.g. student rep), volunteering, practicals, teaching practice, work-integrated learning and trade workshops all count as experience when the student mentions them.
Write in clear South African English, ${data.tone === "friendly" ? "warm and approachable" : "confident and professional"}, first person, no emojis, no clichés like "passionate go-getter".
Produce:
- "headline": max 220 characters, e.g. "BEd Foundation Phase student | Aspiring Grade R–3 teacher | Literacy & classroom tutoring".
- "about": 3 short paragraphs, max 1,800 characters total, ending with what opportunities they are open to.
- "experience": 1-4 entries built ONLY from what they told you, each with a title, organisation and 2-4 achievement bullets starting with a strong verb. Empty array if they gave none.
- "education": school, qualification and details (modules, projects, practicals) — placeholders where unknown.
- "skills": 12-20 skills relevant to their field and target role, mixing technical and people skills.
- "certifications": 3-6 free or low-cost certificates/courses worth adding in their field (real, well-known providers only, e.g. SETA, LinkedIn Learning, Google, Microsoft, Cisco, SACE, SACSSP).
- "featuredIdeas": 3-5 things to pin in the Featured section (portfolio, lesson plan, trade-test certificate, project report).
- "customUrl": a suggested linkedin.com/in/ handle using their name, lower-case with hyphens.
- "openToWork": 3-6 job titles to list under "Open to work".
- "networking": 4-6 concrete next steps (people, groups and professional bodies to follow in their field).
JSON shape: {"headline":"","about":"","experience":[{"title":"","organisation":"","bullets":[""]}],"education":{"school":"","qualification":"","details":""},"skills":[""],"certifications":[""],"featuredIdeas":[""],"customUrl":"","openToWork":[""],"networking":[""]}`,
      JSON.stringify({
        student: profile ?? undefined,
        targetRole: data.targetRole || undefined,
        experienceNotes: data.experience || undefined,
        achievements: data.achievements || undefined,
      }),
    );

    const toList = (v: unknown, max = 25): string[] =>
      (Array.isArray(v)
        ? v.map((x) => String(x).trim())
        : typeof v === "string" && v.trim()
          ? [v.trim()]
          : []
      )
        .filter(Boolean)
        .slice(0, max);
    const r = (result ?? {}) as Partial<LinkedInProfileResult>;
    const edu = (r.education ?? {}) as Partial<LinkedInProfileResult["education"]>;

    return {
      headline: String(r.headline ?? "").slice(0, 220),
      about: String(r.about ?? "").slice(0, 2600),
      experience: (Array.isArray(r.experience) ? r.experience : []).slice(0, 4).map((e) => ({
        title: String((e as LinkedInExperience)?.title ?? ""),
        organisation: String((e as LinkedInExperience)?.organisation ?? ""),
        bullets: toList((e as LinkedInExperience)?.bullets, 5),
      })),
      education: {
        school: String(edu.school ?? ""),
        qualification: String(edu.qualification ?? ""),
        details: String(edu.details ?? ""),
      },
      skills: toList(r.skills, 25),
      certifications: toList(r.certifications, 8),
      featuredIdeas: toList(r.featuredIdeas, 6),
      customUrl: String(r.customUrl ?? "")
        .replace(/^https?:\/\//, "")
        .slice(0, 120),
      openToWork: toList(r.openToWork, 8),
      networking: toList(r.networking, 8),
    } satisfies LinkedInProfileResult;
  });
