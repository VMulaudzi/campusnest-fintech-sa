import { describe, expect, it } from "vitest";
import { closingDateLabel, isOpportunityExpired, stillOpenFilter } from "@/lib/nexus-match";

// 23 Oct 2026, 19:07 in Johannesburg.
const now = new Date("2026-10-23T17:07:00Z");

describe("Nexus closing dates", () => {
  it("treats a listing that closed yesterday as expired", () => {
    expect(isOpportunityExpired("2026-10-22", now)).toBe(true);
  });

  it("keeps a listing that closes today open", () => {
    expect(isOpportunityExpired("2026-10-23", now)).toBe(false);
  });

  it("never hides a listing with no closing date", () => {
    expect(isOpportunityExpired(null, now)).toBe(false);
  });

  it("uses South African time, not UTC, to decide the day", () => {
    // 23:30 UTC on 22 Oct is already 23 Oct in Johannesburg.
    expect(isOpportunityExpired("2026-10-22", new Date("2026-10-22T23:30:00Z"))).toBe(true);
  });

  it("labels listings with no closing date clearly", () => {
    expect(closingDateLabel(null, now)).toBe("No confirmed closing date");
  });

  it("database filter keeps undated and still-open listings", () => {
    expect(stillOpenFilter(now)).toBe("closes_at.is.null,closes_at.gte.2026-10-23");
  });
});
