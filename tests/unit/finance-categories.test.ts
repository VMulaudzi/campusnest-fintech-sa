import { describe, expect, it } from "vitest";
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  invoiceStoragePath,
  normaliseCustomCategory,
} from "@/lib/finance-categories";

describe("building finance categories", () => {
  it("expenses include the categories the owner asked for", () => {
    for (const c of ["gas", "fuel", "student transport", "wifi", "plumbing", "electrical", "carpentry", "painting", "tiling"]) {
      expect(EXPENSE_CATEGORIES).toContain(c);
    }
  });

  it("income includes student transport and WiFi", () => {
    expect(INCOME_CATEGORIES).toContain("student transport");
    expect(INCOME_CATEGORIES).toContain("wifi");
  });

  it("a typed Other item is saved as its own tidy category", () => {
    expect(normaliseCustomCategory("  Pest   Control ")).toBe("pest control");
    expect(normaliseCustomCategory("   ")).toBe("");
  });

  it("invoice photos are filed under the building so access follows building rights", () => {
    const p = invoiceStoragePath("cde81cf6-3839-4298-9250-b8c1ee7ec58c", "IMG_01.HEIC", 1);
    expect(p.startsWith("cde81cf6-3839-4298-9250-b8c1ee7ec58c/1-")).toBe(true);
    expect(p.endsWith(".heic")).toBe(true);
  });
});
