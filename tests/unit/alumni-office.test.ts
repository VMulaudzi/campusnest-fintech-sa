import { describe, expect, it } from "vitest";
import { cleanAudience, describeAudience, needsMentorHelp, rankMentors, scoreMentorMatch } from "@/lib/alumni-office";

const mentor = (over: Partial<Parameters<typeof scoreMentorMatch>[1]> = {}) => ({
  id: "m1",
  full_name: "Thandi Mokoena",
  field_of_study: null,
  qualification: null,
  industry: null,
  job_title: null,
  employer_name: null,
  mentor_topics: [],
  mentor_bio: null,
  ...over,
});

describe("mentor requests needing office help", () => {
  const now = new Date("2026-10-20T12:00:00Z");
  it("flags declined requests", () => {
    expect(needsMentorHelp({ status: "declined", created_at: "2026-10-20T10:00:00Z" }, now)).toBe(true);
  });
  it("flags pending requests waiting 7 days or more", () => {
    expect(needsMentorHelp({ status: "pending", created_at: "2026-10-13T12:00:00Z" }, now)).toBe(true);
  });
  it("does not flag pending requests younger than 7 days", () => {
    expect(needsMentorHelp({ status: "pending", created_at: "2026-10-14T12:00:00Z" }, now)).toBe(false);
  });
  it("does not flag accepted requests", () => {
    expect(needsMentorHelp({ status: "accepted", created_at: "2026-01-01T00:00:00Z" }, now)).toBe(false);
  });
});

describe("mentor matching", () => {
  const need = { topic: "Getting into my industry", message: "I study civil engineering and want advice on site work." };
  it("ranks the mentor in the student's field above an unrelated one", () => {
    const civil = mentor({ id: "a", full_name: "A", field_of_study: "Civil Engineering", mentor_topics: ["Getting into my industry"] });
    const teacher = mentor({ id: "b", full_name: "B", field_of_study: "Education", mentor_topics: ["CV and interviews"] });
    const ranked = rankMentors(need, [teacher, civil]);
    expect(ranked.map((m) => m.id)).toEqual(["a"]);
  });
  it("gives 40 points for an exact help-topic match", () => {
    expect(scoreMentorMatch({ topic: "Career advice", message: "career advice" }, mentor({ mentor_topics: ["Career advice"] }))).toBeGreaterThanOrEqual(40);
  });
  it("never scores above 100", () => {
    const m = mentor({
      field_of_study: "civil engineering site work advice",
      industry: "civil engineering",
      job_title: "site engineer",
      mentor_topics: ["Getting into my industry"],
      mentor_bio: "civil engineering site work advice",
    });
    expect(scoreMentorMatch(need, m)).toBeLessThanOrEqual(100);
  });
});

describe("message audience", () => {
  it("drops empty filters", () => {
    expect(cleanAudience({ year_from: null, statuses: [], field: "  ", mentors: "any", partner_id: null })).toEqual({});
  });
  it("describes an empty audience as all graduates", () => {
    expect(describeAudience({})).toBe("All graduates");
  });
  it("describes a single class year", () => {
    expect(describeAudience({ year_from: 2024, year_to: 2024 })).toBe("Class of 2024");
  });
});
