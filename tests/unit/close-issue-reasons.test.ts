import { describe, expect, it } from "vitest";
import {
  CLOSE_ISSUE_REASONS,
  closeReasonError,
  formatCloseReason,
} from "@/components/close-issue-reasons";

describe("closeReasonError", () => {
  it("blocks closing until a reason is chosen", () => {
    expect(closeReasonError("", "")).toBe("Choose why this issue is being closed.");
    expect(closeReasonError("staff_solved", "")).toBeNull();
  });

  it("requires words when 'Another reason' is picked", () => {
    expect(closeReasonError("other", "")).toBe("Describe the reason in a few words.");
    expect(closeReasonError("other", "  ")) .toBe("Describe the reason in a few words.");
    expect(closeReasonError("other", "Water meter was replaced")).toBeNull();
  });
});

describe("formatCloseReason", () => {
  it("stores the chosen reason exactly as written on screen", () => {
    expect(formatCloseReason("contractor_solved", "")).toBe("Contractor solved the problem");
    expect(formatCloseReason("staff_solved", "")).toBe("Staff solved the problem");
  });

  it("appends an extra note to the chosen reason", () => {
    expect(formatCloseReason("staff_solved", "Replaced the geyser element")).toBe(
      "Staff solved the problem — Replaced the geyser element",
    );
  });

  it("stores only the note when 'Another reason' is picked", () => {
    expect(formatCloseReason("other", "Municipality fixed the street light")).toBe(
      "Municipality fixed the street light",
    );
  });

  it("keeps every offered reason unique and labelable", () => {
    const values = CLOSE_ISSUE_REASONS.map((r) => r.value);
    expect(new Set(values).size).toBe(values.length);
    const note = "Landlord repainted the wall";
    for (const r of CLOSE_ISSUE_REASONS) {
      expect(r.label.length).toBeGreaterThan(3);
      // "Another reason" stores only the typed note; every other reason keeps
      // its label and appends the note after a dash.
      const expected = r.value === "other" ? note : `${r.label} — ${note}`;
      expect(formatCloseReason(r.value, note)).toBe(expected);
    }
  });
});
