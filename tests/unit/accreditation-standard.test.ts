import { describe, expect, it } from "vitest";
import {
  additionCode,
  checklistRights,
  itemAppliesToResidence,
  missingStandardCertificates,
  STANDARD_CERTIFICATES,
} from "@/lib/accreditation-standard";

const UNIVEN = "u-venda";
const UMP = "u-ump";

describe("standard checklist with university additions", () => {
  it("the standard certificates include zoning, approved plans, COO, CoC, fire and both structural certificates", () => {
    expect(STANDARD_CERTIFICATES.map((c) => c.code)).toEqual([
      "PLANS",
      "ZONING",
      "COO",
      "COC",
      "FIRE",
      "STRUCT",
      "ROOF",
    ]);
  });

  it("structural integrity is the Structural Integrity and Roof Loading Certificates by a Professional Engineer", () => {
    const structural = STANDARD_CERTIFICATES.filter((c) => c.group === "Structural integrity");
    expect(structural.map((c) => c.code)).toEqual(["STRUCT", "ROOF"]);
    expect(structural.every((c) => c.title.includes("Professional Engineer"))).toBe(true);
  });

  it("standard items apply to every residence; additions only to residences serving that university", () => {
    expect(itemAppliesToResidence(null, [])).toBe(true);
    expect(itemAppliesToResidence(UNIVEN, [UNIVEN, UMP])).toBe(true);
    expect(itemAppliesToResidence(UNIVEN, [UMP])).toBe(false);
  });

  it("nobody can remove a standard certificate or make it optional", () => {
    const r = checklistRights(
      { university_id: null, standard_code: "FIRE" },
      { isSuperAdmin: true, manageableUniversityIds: [] },
    );
    expect(r).toEqual({ edit: true, remove: false, changeMandatory: false });
  });

  it("university staff manage only their own university's additions", () => {
    const staff = { isSuperAdmin: false, manageableUniversityIds: [UNIVEN] };
    expect(checklistRights({ university_id: UNIVEN, standard_code: null }, staff).remove).toBe(
      true,
    );
    expect(checklistRights({ university_id: UMP, standard_code: null }, staff).edit).toBe(false);
    expect(checklistRights({ university_id: null, standard_code: null }, staff).edit).toBe(false);
  });

  it("finds which standard certificates a scorecard is missing", () => {
    expect(missingStandardCertificates(["PLANS", "COO", "COC", "FIRE", null])).toEqual([
      "ZONING",
      "STRUCT",
      "ROOF",
    ]);
    expect(
      missingStandardCertificates(["PLANS", "ZONING", "COO", "COC", "FIRE", "STRUCT", "ROOF"]),
    ).toEqual([]);
  });

  it("builds a code for a university addition", () => {
    expect(additionCode("UniVen", 36)).toBe("UNIVEN-10");
    expect(additionCode(null, 35)).toBe("UNI-Z");
  });
});
