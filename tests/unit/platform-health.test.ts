import { describe, expect, it } from "vitest";
import { getHealthStatus } from "@/server/platform/health";

describe("getHealthStatus", () => {
  it("reports not-configured when any required value is missing", () => {
    expect(getHealthStatus("nextjs", { DATABASE_URL: "postgres://x" })).toEqual({
      ok: true,
      platform: "nextjs",
      database: "not-configured",
      auth: "not-configured",
    });
  });

  it("reports configured when database and auth values are all present", () => {
    const status = getHealthStatus("owned-node", {
      DATABASE_URL: "postgres://user:pw@host/db",
      CLERK_SECRET_KEY: "sk_test_secret",
      CLERK_PUBLISHABLE_KEY: "pk_test_public",
    });
    expect(status.database).toBe("configured");
    expect(status.auth).toBe("clerk-configured");
  });

  it("never echoes a configuration value", () => {
    const secret = "sk_live_must_not_leak";
    const status = getHealthStatus("nextjs", {
      DATABASE_URL: "postgres://user:pw@host/db",
      CLERK_SECRET_KEY: secret,
      CLERK_PUBLISHABLE_KEY: "pk",
    });
    const body = JSON.stringify(status);
    expect(body).not.toContain(secret);
    expect(body).not.toContain("postgres://");
    expect(Object.keys(status).sort()).toEqual(["auth", "database", "ok", "platform"]);
  });
});
