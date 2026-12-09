import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  hashPayOtp,
  hashPayPin,
  verifyPayOtp,
  verifyPayPin,
} from "../../src/lib/pay-auth-crypto.server";

describe("Grow-Link Pay authentication crypto", () => {
  it("uses a password-hardening KDF and accepts legacy hashes for upgrade", async () => {
    const salt = "test-salt";
    const legacyHash = createHash("sha256").update(`${salt}:4826`).digest("hex");

    await expect(verifyPayPin("4826", salt, legacyHash)).resolves.toEqual({
      valid: true,
      needsRehash: true,
    });

    const upgradedHash = await hashPayPin("4826", salt);
    expect(upgradedHash).not.toContain("4826");
    await expect(verifyPayPin("4826", salt, upgradedHash)).resolves.toEqual({
      valid: true,
      needsRehash: false,
    });
    await expect(verifyPayPin("0000", salt, upgradedHash)).resolves.toEqual({
      valid: false,
      needsRehash: false,
    });
  });

  it("stores an OTP keyed digest rather than the OTP itself", () => {
    const secret = "test-only-signing-key";
    const hash = hashPayOtp("authorization-id", "123456", secret);

    expect(hash).not.toContain("123456");
    expect(verifyPayOtp("authorization-id", "123456", hash, secret)).toBe(true);
    expect(verifyPayOtp("authorization-id", "654321", hash, secret)).toBe(false);
    expect(verifyPayOtp("another-authorization", "123456", hash, secret)).toBe(false);
  });
});
