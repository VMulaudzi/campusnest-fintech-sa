import { describe, expect, it } from "vitest";
import {
  CAREER_FIELDS,
  OPPORTUNITY_TYPE_VALUES,
  assistanceForType,
  cleanAssistanceChoices,
  disciplineChoiceBoost,
  fieldsForOpportunity,
  opportunityInField,
  pickListingsPerCategory,
  validateAssistanceChoices,
  validateDisciplineChoices,
} from "@/lib/nexus-fields";

describe("Nexus career fields", () => {
  it("includes teaching, social work, law and vocational fields", () => {
    const ids = CAREER_FIELDS.map((f) => f.id);
    for (const id of [
      "education",
      "social_work",
      "law",
      "tvet",
      "trades_electrical",
      "trades_building",
    ]) {
      expect(ids).toContain(id);
    }
  });

  it("offers apprenticeships and work placements as opportunity types", () => {
    expect(OPPORTUNITY_TYPE_VALUES).toContain("apprenticeship");
    expect(OPPORTUNITY_TYPE_VALUES).toContain("work_placement");
    expect(OPPORTUNITY_TYPE_VALUES).toContain("skills_programme");
  });

  it("places a Funza Lushaka bursary in Teaching & Education", () => {
    expect(
      opportunityInField(
        { title: "Funza Lushaka Bursary 2027", description: "For BEd students" },
        "education",
      ),
    ).toBe(true);
  });

  it("places a candidate attorney post in Law", () => {
    expect(fieldsForOpportunity({ title: "Candidate Attorney Programme", sector: null })).toContain(
      "law",
    );
  });

  it("places an electrician apprenticeship in electrical trades and TVET", () => {
    const fields = fieldsForOpportunity({
      title: "Electrician Apprenticeship",
      description: "N3 Electrical required, trade test support",
    });
    expect(fields).toContain("trades_electrical");
    expect(fields).toContain("tvet");
  });

  it("does not match keywords inside other words", () => {
    // "tax" must not match "taxi"; "own transport" is not a transport career.
    expect(opportunityInField({ title: "Taxi rank marshal" }, "finance")).toBe(false);
    expect(
      opportunityInField(
        { title: "Data capturer", description: "Must have own transport" },
        "transport",
      ),
    ).toBe(false);
  });

  it("does not treat general 'higher education' bursaries as teaching", () => {
    expect(
      opportunityInField(
        {
          title: "Imfundo Trust Scholarship",
          sector: "Commerce",
          description: "Scholarship for higher education studies",
        },
        "education",
      ),
    ).toBe(false);
    expect(
      opportunityInField({ title: "Fellowship Bursary", sector: "Education" }, "education"),
    ).toBe(true);
  });

  it("trusts an admin-chosen field label exactly", () => {
    expect(
      opportunityInField(
        { title: "Graduate role", sector: "Social Work & Community Development" },
        "social_work",
      ),
    ).toBe(true);
  });
});

describe("Ranked discipline choices", () => {
  it("requires a 1st, 2nd and 3rd choice", () => {
    expect(validateDisciplineChoices(["education", "law", ""])).toBe(
      "Please pick your 3rd choice discipline.",
    );
    expect(validateDisciplineChoices(["education", "law", "tvet"])).toBeNull();
  });

  it("allows up to five choices but no more", () => {
    expect(validateDisciplineChoices(["education", "law", "tvet", "health", "ict"])).toBeNull();
    expect(
      validateDisciplineChoices(["education", "law", "tvet", "health", "ict", "finance"]),
    ).toBe("You can rank up to 5 disciplines.");
  });

  it("rejects the same discipline twice", () => {
    expect(validateDisciplineChoices(["education", "education", "law"])).toBe(
      "Each choice must be a different discipline.",
    );
  });

  it("gives a 1st choice listing more weight than a 3rd choice listing", () => {
    const teaching = { title: "Funza Lushaka Bursary" };
    expect(disciplineChoiceBoost(teaching, ["education", "law", "tvet"])).toBeGreaterThan(
      disciplineChoiceBoost(teaching, ["law", "tvet", "education"]),
    );
    expect(disciplineChoiceBoost(teaching, ["law", "tvet", "ict"])).toBe(0);
  });
});

describe("help categories (internship, job, bursary, graduate programme)", () => {
  it("lets a student pick more than one category", () => {
    expect(cleanAssistanceChoices(["job", "bursary", "internship", "graduate_programme"])).toEqual([
      "bursary",
      "internship",
      "graduate_programme",
      "job",
    ]);
    expect(validateAssistanceChoices(["internship", "job"])).toBeNull();
  });

  it("requires at least one category", () => {
    expect(validateAssistanceChoices([])).not.toBeNull();
    expect(validateAssistanceChoices(["nonsense"])).not.toBeNull();
  });

  it("scholarships count as bursaries and part-time work as jobs", () => {
    expect(assistanceForType("scholarship")).toBe("bursary");
    expect(assistanceForType("part_time")).toBe("job");
  });

  it("scores listings from every chosen category, even when bursaries dominate", () => {
    const listings = [
      ...Array.from({ length: 40 }, (_, i) => ({ id: `b${i}`, type: "bursary" })),
      { id: "j1", type: "job" },
      { id: "i1", type: "internship" },
    ];
    const picked = pickListingsPerCategory(listings, ["bursary", "job", "internship"], 10);
    expect(picked.filter((o) => o.type === "bursary")).toHaveLength(10);
    expect(picked.map((o) => o.id)).toContain("j1");
    expect(picked.map((o) => o.id)).toContain("i1");
  });
});
