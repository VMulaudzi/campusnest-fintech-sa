import { createHash, createHmac, pbkdf2, timingSafeEqual } from "node:crypto";

const PIN_ITERATIONS = 310_000;
const PIN_BYTES = 32;
const HEX_DIGEST = /^[a-f\d]{64}$/i;

function derivePin(pin: string, salt: string, iterations: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    pbkdf2(pin, salt, iterations, PIN_BYTES, "sha256", (error, derived) => {
      if (error) reject(error);
      else resolve(derived);
    });
  });
}

function equalHexDigest(left: string, right: string): boolean {
  if (!HEX_DIGEST.test(left) || !HEX_DIGEST.test(right)) return false;
  return timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

export async function hashPayPin(pin: string, salt: string): Promise<string> {
  const digest = await derivePin(pin, salt, PIN_ITERATIONS);
  return `pbkdf2-sha256$${PIN_ITERATIONS}$${digest.toString("hex")}`;
}

export async function verifyPayPin(
  pin: string,
  salt: string,
  storedHash: string,
): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (HEX_DIGEST.test(storedHash)) {
    const legacyDigest = createHash("sha256").update(`${salt}:${pin}`).digest("hex");
    return { valid: equalHexDigest(legacyDigest, storedHash), needsRehash: true };
  }

  const [algorithm, iterationText, expectedDigest] = storedHash.split("$");
  const iterations = Number(iterationText);
  if (
    algorithm !== "pbkdf2-sha256" ||
    !Number.isInteger(iterations) ||
    iterations < 100_000 ||
    iterations > 1_000_000 ||
    !expectedDigest ||
    !HEX_DIGEST.test(expectedDigest)
  ) {
    return { valid: false, needsRehash: false };
  }

  const actualDigest = (await derivePin(pin, salt, iterations)).toString("hex");
  return { valid: equalHexDigest(actualDigest, expectedDigest), needsRehash: false };
}

export function hashPayOtp(authorizationId: string, code: string, secret: string): string {
  if (!secret) throw new Error("Payment OTP signing secret is not configured.");
  return createHmac("sha256", secret)
    .update(`growlink-pay-otp-v1:${authorizationId}:${code}`)
    .digest("hex");
}

export function verifyPayOtp(
  authorizationId: string,
  code: string,
  storedHash: string,
  secret: string,
): boolean {
  return equalHexDigest(hashPayOtp(authorizationId, code, secret), storedHash);
}
