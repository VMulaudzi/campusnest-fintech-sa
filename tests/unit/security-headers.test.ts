import { describe, expect, it } from "vitest";
import { getSecurityHeaders, withSecurityHeaders } from "../../src/lib/security-headers.server";

describe("security response headers", () => {
  it("adds restrictive content and transport policies in production", () => {
    const headers = getSecurityHeaders({
      NODE_ENV: "production",
      SUPABASE_URL: "https://example-project.supabase.co",
    });

    expect(headers["Strict-Transport-Security"]).toContain("max-age=31536000");
    expect(headers["Strict-Transport-Security"]).not.toContain("includeSubDomains");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(headers["Content-Security-Policy"]).toContain("https://example-project.supabase.co");
    expect(headers["Content-Security-Policy"]).not.toContain("'unsafe-eval'");
  });

  it("preserves the original response while attaching security headers", async () => {
    const response = withSecurityHeaders(new Response("ok", { status: 202 }), { NODE_ENV: "test" });

    expect(response.status).toBe(202);
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    await expect(response.text()).resolves.toBe("ok");
  });
});
