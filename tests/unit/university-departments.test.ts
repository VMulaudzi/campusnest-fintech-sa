import { describe, it, expect } from "vitest";
import {
  effectiveDepartments, departmentAllowsModule, visiblePortalTabs, firstPortalTab, grantableDepartments,
} from "@/lib/university-departments";

describe("university departments", () => {
  it("facilities staff see campus maintenance only, never housing", () => {
    const d = effectiveDepartments(["university_staff"], ["facilities"]);
    expect(visiblePortalTabs(d).map((t) => t.value)).toEqual(["campus-maintenance", "accounts"]);
    expect(firstPortalTab(d)).toBe("campus-maintenance");
    expect(departmentAllowsModule("accommodations", d)).toBe(false);
    expect(departmentAllowsModule("maintenance", d)).toBe(false);
  });
  it("housing officials open on the housing dashboard and see no finance", () => {
    const d = effectiveDepartments(["university_staff"], ["housing"]);
    expect(firstPortalTab(d)).toBe("overview");
    expect(visiblePortalTabs(d).some((t) => t.value === "funding")).toBe(false);
    expect(departmentAllowsModule("pay_batches", d)).toBe(false);
  });
  it("finance opens on funding and sees no housing", () => {
    const d = effectiveDepartments(["university_staff", "finance_officer"], ["finance"]);
    expect(firstPortalTab(d)).toBe("funding");
    expect(departmentAllowsModule("accreditation", d)).toBe(false);
    expect(departmentAllowsModule("pay_batches", d)).toBe(true);
  });
  it("student success opens on opportunities", () => {
    expect(firstPortalTab(effectiveDepartments(["university_staff"], ["student_success"]))).toBe("opportunities");
  });
  it("platform admins and staff without departments are not narrowed", () => {
    expect(effectiveDepartments(["super_admin", "university_staff"], ["facilities"])).toBeNull();
    expect(effectiveDepartments(["university_staff"], null)).toBeNull();
  });
  it("staff can only grant their own departments to new colleagues", () => {
    expect(grantableDepartments(["university_staff"], ["housing"])).toEqual(["housing"]);
    expect(grantableDepartments(["super_admin"], null)).toHaveLength(4);
  });
});
