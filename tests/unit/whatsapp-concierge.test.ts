import { describe, expect, it } from "vitest";
import { handleConciergeMessage, isVerified, normaliseStudentNumber, phoneTail, MAX_ATTEMPTS, VERIFY_MINUTES } from "../../src/lib/whatsapp-concierge.server";

describe("whatsapp concierge identity", () => {
  it("expires verification after the window", () => {
    const now = Date.now();
    expect(isVerified({ student_id: "a", verified_until: new Date(now + 1000).toISOString() }, now)).toBe(true);
    expect(isVerified({ student_id: "a", verified_until: new Date(now - 1000).toISOString() }, now)).toBe(false);
    expect(isVerified({ student_id: null, verified_until: new Date(now + 1000).toISOString() }, now)).toBe(false);
  });
  it("locks after 3 attempts with a 30 minute session", () => {
    expect(MAX_ATTEMPTS).toBe(3);
    expect(VERIFY_MINUTES).toBe(30);
  });
  it("compares student numbers ignoring spaces and case", () => {
    expect(normaliseStudentNumber(" 2300 3743 ")).toBe("23003743");
  });
  it("matches a WhatsApp number to a phone saved in any local format", () => {
    expect(phoneTail("+27829626409")).toBe(phoneTail("0829626409"));
    expect(phoneTail("+27728362414")).toBe(phoneTail("728362414"));
    expect(phoneTail("12345")).toBe("");
  });
});

function conciergeDb(initial: Record<string, unknown> = {}) {
  let session: Record<string, unknown> = { state: "idle", ...initial };
  const reports: unknown[] = [];
  const db = {
    from(table: string): any {
      const chain: any = {
        select: () => chain, ilike: () => chain, eq: () => chain,
        in: () => chain, order: () => chain,
        limit: async () => ({ data: table === "students" ? [{ id: "student-a", first_name: "Test", student_number: "12345678", phone: "0820000000" }] : [] }),
        maybeSingle: async () => ({ data: table === "allocations" ? { room_id: "room-a", rooms: { accommodation_id: "building-a" } } : session }),
        upsert: async (value: Record<string, unknown>) => { session = value; return { error: null }; },
        insert: (value: unknown) => { reports.push(value); return { select: () => ({ single: async () => ({ data: { id: "report-a" }, error: null }) }) }; },
      };
      // Allocation lookup chains limit().maybeSingle().
      if (table === "allocations") chain.limit = () => chain;
      return chain;
    },
  };
  return { db, reports, session: () => session };
}

describe("WhatsApp residence handoff", () => {
  it("leaves a normal student reply for the residence inbox without starting verification", async () => {
    const fixture = conciergeDb();
    expect(await handleConciergeMessage(fixture.db, "+27820000000", "the plumber still hasn't come")).toBeNull();
    expect(fixture.session().state).toBe("idle");
  });

  it("leaves normal replies for staff even during a verified menu session", async () => {
    const fixture = conciergeDb({ state: "menu", student_id: "student-a", verified_until: new Date(Date.now() + 60000).toISOString() });
    expect(await handleConciergeMessage(fixture.db, "+27820000000", "Please send someone today")).toBeNull();
  });

  it("allows HUMAN to exit an active locked flow without creating a report", async () => {
    const fixture = conciergeDb({ state: "report_confirm", locked_until: new Date(Date.now() + 60000).toISOString(), draft: { description: "Leak" } });
    expect(await handleConciergeMessage(fixture.db, "+27820000000", "HUMAN")).toBeNull();
    expect(fixture.session().state).toBe("idle");
    expect(fixture.session().verified_until).toBeNull();
    expect(fixture.reports).toHaveLength(0);
  });

  it("still requires identity verification before allowance lookup", async () => {
    const fixture = conciergeDb();
    await handleConciergeMessage(fixture.db, "+27820000000", "2");
    expect(fixture.session().state).toBe("verify");
    await handleConciergeMessage(fixture.db, "+27820000000", "wrong-number");
    expect(fixture.session().failed_attempts).toBe(1);
    await handleConciergeMessage(fixture.db, "+27820000000", "12345678");
    expect(fixture.session().student_id).toBe("student-a");
    expect(fixture.session().state).toBe("menu");
    expect(await handleConciergeMessage(fixture.db, "+27820000000", "2")).toContain("No allowance payments");
    expect(await handleConciergeMessage(fixture.db, "+27820000000", "1")).toContain("no maintenance reports");
  });

  it("creates a maintenance report only after YES and never after NO", async () => {
    const fixture = conciergeDb({ state: "menu", student_id: "student-a", verified_until: new Date(Date.now() + 60000).toISOString() });
    for (const reply of ["3", "1", "The kitchen tap is leaking", "NO"]) await handleConciergeMessage(fixture.db, "+27820000000", reply);
    expect(fixture.reports).toHaveLength(0);
    for (const reply of ["3", "1", "The kitchen tap is leaking"]) await handleConciergeMessage(fixture.db, "+27820000000", reply);
    expect(fixture.reports).toHaveLength(0);
    await handleConciergeMessage(fixture.db, "+27820000000", "YES");
    expect(fixture.reports).toHaveLength(1);
    expect(fixture.reports[0]).toMatchObject({ student_id: "student-a", accommodation_id: "building-a", category: "plumbing" });
  });
});
