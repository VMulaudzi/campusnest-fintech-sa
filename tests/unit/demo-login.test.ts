import { describe, expect, it } from "vitest";
import { DEMO_LOGIN_ACCOUNTS } from "@/lib/demo-login.functions";

describe("demo login accounts", () => {
  it("offers the four requested fictional portals", () => {
    expect(Object.keys(DEMO_LOGIN_ACCOUNTS).sort()).toEqual(["finance", "housing", "landlord", "student"]);
  });

  it("never uses a real user email for one-tap sign-in", () => {
    for (const account of Object.values(DEMO_LOGIN_ACCOUNTS)) {
      expect(account.email.endsWith("@demo.grow-link.co.za")).toBe(true);
      expect(account.email).not.toBe("andymatakanye@me.com");
      expect(account.email).not.toContain("privaterelay.appleid.com");
    }
  });
});
