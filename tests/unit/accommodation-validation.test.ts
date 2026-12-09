import { describe, expect, it } from "vitest";
import { validateAccommodation } from "@/lib/accommodation-validation";

describe("validateAccommodation", () => {
  it("accepts a new draft residence with only a name and email", () => {
    expect(
      validateAccommodation({
        name: "Mulamuleli Residence",
        contact_email: "mulamulelires@gmail.com",
        accreditation_status: "draft",
      }),
    ).toEqual([]);
  });

  it("does not block a draft residence that already has a reference number", () => {
    expect(
      validateAccommodation({
        name: "Res",
        accreditation_status: "draft",
        nsfas_reg_number: "ABC123",
      }),
    ).toEqual([]);
  });

  it("still requires a name", () => {
    expect(validateAccommodation({ name: "  " })).toContain("Accommodation name is required.");
  });

  it("still requires a reference number for accredited residences", () => {
    expect(validateAccommodation({ name: "Res", accreditation_status: "accredited" })).toContain(
      "Accredited residences need an accreditation reference number.",
    );
  });
});
