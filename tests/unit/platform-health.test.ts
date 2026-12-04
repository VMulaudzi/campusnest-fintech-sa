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

  it("reports the database and Clerk separately", () => {
    const status = getHealthStatus("owned-node", {
      DATABASE_URL: "postgres://user:pw@host/db",
      CLERK_SECRET_KEY: "sk_test_secret",
      CLERK_PUBLISHABLE_KEY: "pk_test_public",
    });
    expect(status.database).toBe("configured");
    expect(status.auth).toBe("clerk-configured");
    expect(getHealthStatus("nextjs", { DATABASE_URL: "postgres://x" }).auth).toBe("not-configured");
  });

  it("reports Cognito when it is the selected provider", () => {
    const status = getHealthStatus("nextjs", {
      AUTH_PROVIDER: "cognito",
      COGNITO_USER_POOL_ID: "eu-west-1_x",
      COGNITO_CLIENT_ID: "client",
    });
    expect(status.auth).toBe("cognito-configured");
  });

  it("never echoes a configuration value", () => {
    const secret = "sk_live_must_not_leak";
    const status = getHealthStatus("nextjs", {
      DATABASE_URL: "postgres://user:pw@host/db",
      CLERK_SECRET_KEY: secret,
      CLERK_PUBLISHABLE_KEY: "pk",
      COGNITO_USER_POOL_ID: "eu-west-1_pool",
      COGNITO_CLIENT_ID: "client-id-value",
    });
    const body = JSON.stringify(status);
    expect(body).not.toContain(secret);
    expect(body).not.toContain("postgres://");
    expect(body).not.toContain("eu-west-1_pool");
    expect(Object.keys(status).sort()).toEqual(["auth", "database", "ok", "platform"]);
  });
});
