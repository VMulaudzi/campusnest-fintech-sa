import { describe, expect, it } from "vitest";
import { getPlatformEnvironment, requireEnvironment } from "@/server/platform/environment";

describe("platform environment", () => {
  it("returns only explicitly configured values", () => {
    delete process.env.DATABASE_URL;
    expect(getPlatformEnvironment().databaseUrl).toBeUndefined();
  });

  it("fails closed when required configuration is absent", () => {
    delete process.env.CLERK_SECRET_KEY;
    expect(() => requireEnvironment("clerkSecretKey")).toThrow(
      "Required platform configuration is missing: clerkSecretKey",
    );
  });
});
