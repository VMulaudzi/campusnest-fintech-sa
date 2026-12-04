import { describe, expect, it } from "vitest";
import { buildConnectionOptions } from "@/server/db/connection-options";

const RDS = "postgres://u:p@grow.abc.eu-west-1.rds.amazonaws.com:5432/app";

describe("buildConnectionOptions", () => {
  it("uses TLS for remote hosts by default", () => {
    expect(buildConnectionOptions(RDS, {})).toEqual({ ssl: "require", max: 10 });
  });
  it("skips TLS for localhost", () => {
    expect(buildConnectionOptions("postgres://u:p@localhost:5432/app", {}).ssl).toBe(false);
  });
  it("verifies the certificate with a supplied CA", () => {
    const o = buildConnectionOptions(RDS, { DATABASE_SSL: "verify", DATABASE_SSL_CA: "PEM" });
    expect(o.ssl).toEqual({ rejectUnauthorized: true, ca: "PEM" });
  });
  it("only disables TLS when asked", () => {
    expect(buildConnectionOptions(RDS, { DATABASE_SSL: "disable" }).ssl).toBe(false);
  });
  it("rejects bad settings", () => {
    expect(() => buildConnectionOptions(RDS, { DATABASE_SSL: "maybe" })).toThrow();
    expect(() => buildConnectionOptions(RDS, { DATABASE_POOL_MAX: "0" })).toThrow();
    expect(() => buildConnectionOptions("not a url", {})).toThrow();
  });
  it("does not put the connection string in errors", () => {
    expect(() => buildConnectionOptions("secretpw-not-a-url", {})).toThrow(/not a valid connection URL$/);
  });
});
