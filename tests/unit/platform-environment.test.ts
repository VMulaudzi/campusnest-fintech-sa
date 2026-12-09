import { describe, expect, it } from "vitest";
import { getPlatformEnvironment, requireEnvironment } from "@/server/platform/environment";

describe("platform environment", () => {
  it("returns only explicitly configured values", () => {
    delete process.env.SUPABASE_URL;
    expect(getPlatformEnvironment().supabaseUrl).toBeUndefined();
  });

  it("fails closed when required configuration is absent", () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(() => requireEnvironment("supabaseServiceRoleKey")).toThrow(
      "Required platform configuration is missing: supabaseServiceRoleKey",
    );
  });
});
