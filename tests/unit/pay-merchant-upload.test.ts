import { describe, expect, it } from "vitest";
import { validateMerchantRow } from "../../src/lib/pay-merchant-upload";

describe("merchant bank status imports", () => {
  it("does not accept an imported verified claim as bank verification", () => {
    const result = validateMerchantRow(
      {
        name: "Example Provider",
        merchantType: "accommodation_provider",
        bankName: "Example Bank",
        accountHolder: "Example Provider",
        accountNumber: "123456789",
        bankStatus: "verified",
      },
      0,
    );

    expect(result.errors).toEqual([]);
    expect(result.row?.bankStatus).toBe("pending");
    expect(result.warnings).toContainEqual(
      expect.objectContaining({
        field: "Bank Status",
        message: expect.stringContaining("not accepted"),
      }),
    );
  });
});
