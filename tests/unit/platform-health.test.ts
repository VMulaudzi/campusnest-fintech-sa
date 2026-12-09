import { describe, expect, it } from "vitest";
import { getHealthStatus } from "@/server/platform/health";

describe("getHealthStatus", () => {
  it("reports not-configured when nothing is set", () => {
    expect(getHealthStatus("nextjs", {})).toEqual({
      ok: true,
      platform: "nextjs",
      database: "not-configured",
      auth: "not-configured",
    });
  });

  it("reports Supabase database and authentication configuration", () => {
    const status = getHealthStatus("owned-node", {
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    });
    expect(status.database).toBe("configured");
    expect(status.auth).toBe("supabase-configured");
    const legacyDatabaseOnly = getHealthStatus("nextjs", {
      DATABASE_URL: "postgres://x",
    });
    expect(legacyDatabaseOnly.database).toBe("not-configured");
    expect(legacyDatabaseOnly.auth).toBe("not-configured");
  });

  it("accepts the legacy Supabase anon-key variable", () => {
    const status = getHealthStatus("nextjs", {
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_ANON_KEY: "legacy-anon",
    });
    expect(status.database).toBe("configured");
    expect(status.auth).toBe("supabase-configured");
  });

  it("never echoes a configuration value", () => {
    const secret = "sb_secret_must_not_leak";
    const status = getHealthStatus("nextjs", {
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
      SUPABASE_SERVICE_ROLE_KEY: secret,
    });
    const body = JSON.stringify(status);
    expect(body).not.toContain(secret);
    expect(body).not.toContain("https://example.supabase.co");
    expect(Object.keys(status).sort()).toEqual(["auth", "database", "ok", "platform"]);
  });
});
