import { describe, it, expect } from "vitest";
import {
  approvalBlockers,
  canMarkProvided,
  evidenceNeeded,
  evidencePath,
  isAllowedEvidence,
  mandatoryState,
  outstandingChecklistItems,
  STANDARD_EVIDENCE,
} from "@/lib/accreditation-evidence";
import { STANDARD_CERTIFICATES } from "@/lib/accreditation-standard";

describe("mandatory certificates (CoC, COO, Fire Certificate)", () => {
  it("N/A never counts as provided", () => {
    expect(mandatoryState({ score: null, is_not_applicable: true })).toBe("missing");
  });
  it("a positive score counts as provided", () => {
    expect(mandatoryState({ score: 10, is_not_applicable: false })).toBe("provided");
  });
  it("zero counts as missing", () => {
    expect(mandatoryState({ score: 0, is_not_applicable: false })).toBe("missing");
  });
  it("cannot be marked provided without an evidence file", () => {
    expect(canMarkProvided(0)).toBe(false);
    expect(canMarkProvided(1)).toBe(true);
  });
});

describe("evidence files", () => {
  it("accepts camera photos and PDFs", () => {
    expect(isAllowedEvidence({ name: "image.jpg", type: "image/jpeg", size: 2_000_000 }).ok).toBe(
      true,
    );
    expect(isAllowedEvidence({ name: "coc.pdf", type: "application/pdf", size: 500_000 }).ok).toBe(
      true,
    );
    expect(isAllowedEvidence({ name: "IMG_1.HEIC", type: "", size: 500_000 }).ok).toBe(true);
  });
  it("rejects files over 25 MB and other file types", () => {
    expect(
      isAllowedEvidence({ name: "big.pdf", type: "application/pdf", size: 26 * 1024 * 1024 }).ok,
    ).toBe(false);
    expect(
      isAllowedEvidence({ name: "run.exe", type: "application/x-msdownload", size: 1000 }).ok,
    ).toBe(false);
  });
  it("stores evidence under the application folder", () => {
    expect(evidencePath("app1", "crit1", "my cert.pdf", 5)).toBe(
      "app1/evidence/crit1/5_my_cert.pdf",
    );
  });
});

describe("submitting with unchecked checklist items", () => {
  const reqs = [
    {
      id: "r1",
      code: "GEN-1",
      title: "Cleaning roster",
      category: "General",
      is_mandatory: false,
      sort_order: 1,
    },
    {
      id: "r2",
      code: "COC",
      title: "Electrical CoC",
      category: "Building Compliance",
      is_mandatory: true,
      sort_order: 5,
    },
    {
      id: "r3",
      code: "FIRE",
      title: "Fire Certificate",
      category: "Building Compliance",
      is_mandatory: true,
      sort_order: 6,
    },
  ];
  it("lists only the pending items by name", () => {
    const out = outstandingChecklistItems(
      [
        { id: "i1", requirement_id: "r1", status: "pending" },
        { id: "i2", requirement_id: "r2", status: "compliant" },
        { id: "i3", requirement_id: "r3", status: "pending" },
      ],
      reqs,
    );
    expect(out.map((o) => o.title)).toEqual(["Fire Certificate", "Cleaning roster"]);
  });
  it("puts mandatory items first and flags them", () => {
    const out = outstandingChecklistItems(
      [
        { id: "i1", requirement_id: "r1", status: "pending" },
        { id: "i2", requirement_id: "r2", status: "pending" },
      ],
      reqs,
    );
    expect(out[0]).toMatchObject({ code: "COC", mandatory: true });
    expect(out[1]).toMatchObject({ code: "GEN-1", mandatory: false });
  });
  it("is empty when nothing is pending", () => {
    expect(
      outstandingChecklistItems(
        [{ id: "i1", requirement_id: "r1", status: "not_applicable" }],
        reqs,
      ),
    ).toEqual([]);
  });
});

describe("approval blockers (mirrors accreditation_missing_mandatory)", () => {
  const reqs = [
    {
      id: "coc",
      title: "Electrical CoC",
      is_mandatory: true,
      standard_code: "COC",
      university_id: null,
      sort_order: 1,
    },
    {
      id: "fire",
      title: "Fire Certificate",
      is_mandatory: true,
      standard_code: "FIRE",
      university_id: null,
      sort_order: 2,
    },
    {
      id: "roof",
      title: "Roof Loading Certificate",
      is_mandatory: true,
      standard_code: "ROOF",
      university_id: null,
      sort_order: 3,
    },
    {
      id: "lamp",
      title: "Study lamp",
      is_mandatory: false,
      standard_code: null,
      university_id: null,
      sort_order: 4,
    },
  ];
  it("a certificate marked Compliant without a file still blocks approval", () => {
    const out = approvalBlockers(
      [
        { requirement_id: "coc", status: "compliant" },
        { requirement_id: "fire", status: "compliant" },
        { requirement_id: "roof", status: "compliant" },
      ],
      reqs,
      (id) => (id === "fire" || id === "roof" ? 1 : 0),
    );
    expect(out).toEqual([{ requirementId: "coc", title: "Electrical CoC", reason: "no_evidence" }]);
  });
  it("a standard certificate missing from the checklist blocks approval", () => {
    const out = approvalBlockers(
      [
        { requirement_id: "coc", status: "compliant" },
        { requirement_id: "fire", status: "compliant" },
      ],
      reqs,
      () => 1,
    );
    expect(out.map((b) => [b.requirementId, b.reason])).toEqual([["roof", "not_on_checklist"]]);
  });
  it("pending and not-met mandatory items block; optional items never do", () => {
    const out = approvalBlockers(
      [
        { requirement_id: "coc", status: "pending" },
        { requirement_id: "fire", status: "non_compliant" },
        { requirement_id: "roof", status: "compliant" },
        { requirement_id: "lamp", status: "non_compliant" },
      ],
      reqs,
      () => 1,
    );
    expect(out.map((b) => b.reason)).toEqual(["not_answered", "not_met"]);
  });
  it("is empty when every mandatory certificate is Compliant with evidence", () => {
    expect(
      approvalBlockers(
        reqs.map((r) => ({ requirement_id: r.id, status: "compliant" })),
        reqs,
        () => 1,
      ),
    ).toEqual([]);
  });
});

describe("evidence needed", () => {
  it("every standard certificate has its own evidence description", () => {
    for (const c of STANDARD_CERTIFICATES) expect(STANDARD_EVIDENCE[c.code]).toBeTruthy();
  });
  it("Professional Engineer certificates ask for the Pr Eng number", () => {
    expect(evidenceNeeded({ standard_code: "STRUCT", is_mandatory: true })).toMatch(
      /Pr Eng number/,
    );
    expect(evidenceNeeded({ standard_code: "ROOF", is_mandatory: true })).toMatch(/Pr Eng number/);
  });
  it("Wi-Fi asks for 4 points at the minimum speed", () => {
    expect(
      evidenceNeeded({ is_mandatory: false, answer_type: "wifi_points", min_value: 10 }),
    ).toMatch(/4 points.*10 Mbps/);
  });
});
