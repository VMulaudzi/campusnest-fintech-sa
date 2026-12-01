/**
 * Graduate & Alumni Office rules: partner kinds, partner relationships, message
 * audiences and mentor matching. Used by the Alumni Office page; the database
 * functions alumni_audience / send_alumni_message / suggest_alumni_mentor
 * enforce the same scope on the server.
 */

export const PARTNER_KINDS = [
  { id: "employer", label: "Employer" },
  { id: "bursary_funder", label: "Bursary funder" },
  { id: "industry_body", label: "Industry body / SETA" },
  { id: "professional_body", label: "Professional body" },
  { id: "government", label: "Government department" },
  { id: "ngo", label: "NGO / community organisation" },
  { id: "other", label: "Other" },
] as const;
export type PartnerKind = (typeof PARTNER_KINDS)[number]["id"];

export function partnerKindLabel(id: string | null | undefined): string {
  return PARTNER_KINDS.find((k) => k.id === id)?.label ?? "Other";
}

export const PARTNER_RELATIONSHIPS = [
  { id: "employed", label: "Employed" },
  { id: "internship", label: "Internship" },
  { id: "learnership", label: "Learnership" },
  { id: "graduate_programme", label: "Graduate programme" },
  { id: "bursary", label: "Bursary / sponsorship" },
  { id: "mentoring", label: "Mentoring" },
  { id: "volunteering", label: "Volunteering" },
  { id: "other", label: "Other" },
] as const;
export type PartnerRelationship = (typeof PARTNER_RELATIONSHIPS)[number]["id"];

export function relationshipLabel(id: string | null | undefined): string {
  return PARTNER_RELATIONSHIPS.find((r) => r.id === id)?.label ?? "Other";
}

export const MESSAGE_KINDS = [
  { id: "event", label: "Event invitation" },
  { id: "opportunity", label: "Opportunity" },
  { id: "mentorship", label: "Mentorship call" },
  { id: "news", label: "News update" },
  { id: "general", label: "General message" },
] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number]["id"];

export function messageKindLabel(id: string | null | undefined): string {
  return MESSAGE_KINDS.find((k) => k.id === id)?.label ?? "Message";
}

/** Filters for "who receives this message". Empty values mean "everyone". */
export type AlumniAudience = {
  year_from?: number | null;
  year_to?: number | null;
  statuses?: string[];
  field?: string;
  mentors?: "any" | "only" | "not";
  partner_id?: string | null;
};

/** Drop empty filters so the saved audience only shows what was chosen. */
export function cleanAudience(a: AlumniAudience): AlumniAudience {
  const out: AlumniAudience = {};
  if (a.year_from) out.year_from = Math.trunc(a.year_from);
  if (a.year_to) out.year_to = Math.trunc(a.year_to);
  if (a.statuses && a.statuses.length) out.statuses = [...a.statuses];
  const field = (a.field ?? "").trim();
  if (field) out.field = field;
  if (a.mentors && a.mentors !== "any") out.mentors = a.mentors;
  if (a.partner_id) out.partner_id = a.partner_id;
  return out;
}

/** Plain-language summary of an audience for the message history. */
export function describeAudience(
  a: AlumniAudience,
  opts: { partnerName?: (id: string) => string | undefined; statusLabel?: (id: string) => string } = {},
): string {
  const parts: string[] = [];
  if (a.year_from && a.year_to) parts.push(a.year_from === a.year_to ? `Class of ${a.year_from}` : `Classes ${a.year_from}–${a.year_to}`);
  else if (a.year_from) parts.push(`Graduated ${a.year_from} or later`);
  else if (a.year_to) parts.push(`Graduated ${a.year_to} or earlier`);
  if (a.statuses?.length) parts.push(a.statuses.map((s) => opts.statusLabel?.(s) ?? s).join(" / "));
  if (a.field) parts.push(`Field: ${a.field}`);
  if (a.mentors === "only") parts.push("Mentors only");
  if (a.mentors === "not") parts.push("Not yet mentoring");
  if (a.partner_id) parts.push(`Linked to ${opts.partnerName?.(a.partner_id) ?? "a partner"}`);
  return parts.length ? parts.join(" · ") : "All graduates";
}

/* ------------------------------------------------------------------ */
/* Mentor matching                                                     */
/* ------------------------------------------------------------------ */

const STOP_WORDS = new Set(
  "a an and are as at be but by can for from have help how i in into is it its me my of on or our so that the their them this to want we with would you your about any some like please need get also more work working".split(
    " ",
  ),
);

/** Lower-case keywords (3+ letters, no filler words). */
export function keywords(text: string | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const raw of (text ?? "").toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 3 || STOP_WORDS.has(raw)) continue;
    // crude singular: "engineers" → "engineer", "accounting" kept as is
    out.add(raw.length > 4 && raw.endsWith("s") && !raw.endsWith("ss") ? raw.slice(0, -1) : raw);
  }
  return out;
}

export type MentorCandidate = {
  id: string;
  full_name: string;
  field_of_study: string | null;
  qualification: string | null;
  industry: string | null;
  job_title: string | null;
  employer_name: string | null;
  mentor_topics: string[] | null;
  mentor_bio: string | null;
};

export type MentorNeed = { topic: string | null; message: string | null };

/**
 * Score 0–100 for how well a mentor fits a student's request. Topic matches
 * (the mentor's chosen help areas) weigh most, then field/industry/job words,
 * then words in the mentor's bio.
 */
export function scoreMentorMatch(need: MentorNeed, mentor: MentorCandidate): number {
  const wanted = keywords(`${need.topic ?? ""} ${need.message ?? ""}`);
  if (!wanted.size) return 0;
  const topic = (need.topic ?? "").trim().toLowerCase();
  let score = 0;
  if (topic && (mentor.mentor_topics ?? []).some((t) => t.toLowerCase() === topic)) score += 40;

  const professional = keywords(
    [mentor.field_of_study, mentor.qualification, mentor.industry, mentor.job_title, mentor.employer_name].join(" "),
  );
  const topicWords = keywords((mentor.mentor_topics ?? []).join(" "));
  const bio = keywords(mentor.mentor_bio);
  let prof = 0;
  let top = 0;
  let b = 0;
  for (const w of wanted) {
    if (professional.has(w)) prof++;
    else if (topicWords.has(w)) top++;
    else if (bio.has(w)) b++;
  }
  score += Math.min(36, prof * 12) + Math.min(14, top * 7) + Math.min(10, b * 5);
  return Math.min(100, score);
}

/** Best mentors first; mentors with no overlap are left out. */
export function rankMentors<T extends MentorCandidate>(need: MentorNeed, mentors: T[], limit = 3): Array<T & { score: number }> {
  return mentors
    .map((m) => ({ ...m, score: scoreMentorMatch(need, m) }))
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || a.full_name.localeCompare(b.full_name))
    .slice(0, limit);
}

/** A request needs office help if it was declined or has waited a week or more. */
export function needsMentorHelp(r: { status: string; created_at: string }, now = new Date()): boolean {
  if (r.status === "declined") return true;
  if (r.status !== "pending") return false;
  const waited = now.getTime() - new Date(r.created_at).getTime();
  return waited >= 7 * 24 * 60 * 60 * 1000;
}

/* ------------------------------------------------------------------ */
/* University and partner opportunities                                */
/* ------------------------------------------------------------------ */

/**
 * Who posted a Graduate & Alumni Office opportunity and where it stands.
 * - University posts (university_id set) go live straight away.
 * - Office posts for a partner (review_status null) go live straight away.
 * - Partner logins submit with review_status "pending"; the database keeps them
 *   hidden from students until the office approves them.
 */
export type OpportunityReviewState = "live" | "hidden" | "pending" | "rejected";

export function opportunityReviewState(o: { is_active: boolean; review_status?: string | null }): OpportunityReviewState {
  if (o.review_status === "pending") return "pending";
  if (o.review_status === "rejected") return "rejected";
  return o.is_active ? "live" : "hidden";
}

export function reviewStateLabel(s: OpportunityReviewState): string {
  return { live: "Live on Nexus", hidden: "Hidden", pending: "Waiting for approval", rejected: "Not approved" }[s];
}

export type OpportunityDraft = {
  title: string;
  type: string;
  location: string;
  closes_at: string;
  application_url: string;
  description: string;
};

export const EMPTY_OPPORTUNITY_DRAFT: OpportunityDraft = {
  title: "",
  type: "internship",
  location: "",
  closes_at: "",
  application_url: "",
  description: "",
};

/** Returns a plain-language problem with the draft, or null when it can be posted. `today` is YYYY-MM-DD. */
export function validateOpportunityDraft(d: OpportunityDraft, today: string): string | null {
  if (d.title.trim().length < 3) return "Give the opportunity a title.";
  if (!/^https?:\/\/\S+\.\S+$/i.test(d.application_url.trim())) {
    return "Add the link to the listing's own apply page (starting with https://).";
  }
  if (d.closes_at && d.closes_at < today) return "The closing date has already passed.";
  return null;
}

/** A rejection must say why, so the partner knows what to fix. */
export function validateRejectionNote(note: string): string | null {
  return note.trim().length < 5 ? "Tell the partner why so they can fix and resubmit it." : null;
}
