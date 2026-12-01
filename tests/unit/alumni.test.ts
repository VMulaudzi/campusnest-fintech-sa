import { describe, expect, it } from "vitest";
import { alumniInviteLink, normaliseStatus, parseAlumniCsv, summariseOutcomes } from "@/lib/alumni";

const NOW = new Date("2026-10-26T12:00:00Z");

describe("parseAlumniCsv", () => {
  it("reads a university graduate list with flexible headers", () => {
    const csv = [
      "First name,Surname,Email,Graduation year,Qualification,Status,Employer",
      'Thandi,Mokoena,THANDI@example.com,2024,"BEd, Foundation Phase",Employed,Dept of Education',
      "Sipho,Ndlovu,,2025,Diploma Electrical,unemployed,",
    ].join("\n");
    const { rows, errors } = parseAlumniCsv(csv, NOW);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      full_name: "Thandi Mokoena",
      email: "thandi@example.com",
      graduation_year: 2024,
      qualification: "BEd, Foundation Phase",
      employment_status: "employed",
      employer_name: "Dept of Education",
    });
    expect(rows[1]).toMatchObject({ email: null, employment_status: "seeking" });
  });

  it("reports exact spreadsheet line numbers for bad rows", () => {
    const csv = [
      "Full name,Email,Graduation year",
      "A,a@example.com,2024",
      "Lindiwe Zulu,not-an-email,2024",
      "Musa Khumalo,musa@example.com,1890",
      "Musa K,musa@example.com,2024",
      "Ok Person,ok@example.com,2024",
    ].join("\n");
    const { rows, errors } = parseAlumniCsv(csv, NOW);
    expect(rows.map((r) => r.full_name)).toEqual(["Musa K", "Ok Person"]);
    expect(errors.map((e) => e.line)).toEqual([2, 3, 4]);
  });

  it("flags a repeated email in the same file", () => {
    const csv = "Name,Email\nOne Person,x@example.com\nTwo Person,X@example.com";
    const { errors } = parseAlumniCsv(csv, NOW);
    expect(errors).toEqual([{ line: 3, message: "Email x@example.com appears twice in this file." }]);
  });

  it("rejects a file without a name column", () => {
    expect(parseAlumniCsv("Email\na@example.com", NOW).errors[0].line).toBe(1);
  });
});

describe("normaliseStatus", () => {
  it("maps everyday wording to statuses", () => {
    expect(normaliseStatus("Own business")).toBe("self_employed");
    expect(normaliseStatus("Learnership")).toBe("internship");
    expect(normaliseStatus("Honours")).toBe("further_study");
    expect(normaliseStatus("")).toBe("unknown");
    expect(normaliseStatus("banana")).toBeNull();
  });
});

describe("summariseOutcomes", () => {
  it("counts employment rate only among graduates who reported a status", () => {
    const s = summariseOutcomes([
      { employment_status: "employed", graduation_year: 2025, user_id: "u1", open_to_mentor: true },
      { employment_status: "internship", graduation_year: 2025, user_id: null, open_to_mentor: false },
      { employment_status: "seeking", graduation_year: 2024, user_id: null, open_to_mentor: false },
      { employment_status: "further_study", graduation_year: 2024, user_id: "u2", open_to_mentor: false },
      { employment_status: "unknown", graduation_year: 2024, user_id: null, open_to_mentor: false },
    ]);
    expect(s.total).toBe(5);
    expect(s.reported).toBe(4);
    expect(s.inWork).toBe(2);
    expect(s.employmentRate).toBe(50);
    expect(s.responseRate).toBe(80);
    expect(s.joined).toBe(2);
    expect(s.mentors).toBe(1);
    expect(s.byYear[0]).toEqual({ year: 2025, total: 2, inWork: 2, furtherStudy: 0, seeking: 0 });
  });
});

describe("alumniInviteLink", () => {
  it("opens sign-up with the Graduate option", () => {
    expect(alumniInviteLink("https://www.grow-link.co.za/")).toBe("https://www.grow-link.co.za/auth?mode=signup&as=graduate");
  });
});
