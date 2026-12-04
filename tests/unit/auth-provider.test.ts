import { generateKeyPairSync, createSign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CognitoJwtVerifier } from "aws-jwt-verify";
import { selectAuthProvider } from "@/server/auth/auth-provider";
import { authenticateCognitoRequest, authenticateCognitoToken } from "@/server/auth/cognito.server";

const POOL = "eu-west-1_TestPool1";
const CLIENT = "testclientid123";
const ISSUER = `https://cognito-idp.eu-west-1.amazonaws.com/${POOL}`;

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };

function b64(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}
function sign(claims: Record<string, unknown>, key = privateKey) {
  const head = b64({ alg: "RS256", kid: "k1", typ: "JWT" });
  const body = b64(claims);
  const sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(key).toString("base64url");
  return `${head}.${body}.${sig}`;
}
const now = Math.floor(Date.now() / 1000);
const goodClaims = {
  sub: "user-123",
  iss: ISSUER,
  token_use: "access",
  client_id: CLIENT,
  iat: now,
  exp: now + 600,
  "cognito:groups": ["student"],
};

function verifier() {
  const v = CognitoJwtVerifier.create({ userPoolId: POOL, clientId: CLIENT, tokenUse: null });
  v.cacheJwks({ keys: [jwk] } as never);
  return v;
}

describe("Cognito token verification", () => {
  it("accepts a valid token and maps groups to roles", async () => {
    const principal = await authenticateCognitoToken(sign(goodClaims), verifier());
    expect(principal).toEqual({ subject: "user-123", email: undefined, roles: ["student"] });
  });

  it("rejects an expired token", async () => {
    expect(await authenticateCognitoToken(sign({ ...goodClaims, exp: now - 10 }), verifier())).toBeNull();
  });

  it("rejects a token for another app client", async () => {
    expect(await authenticateCognitoToken(sign({ ...goodClaims, client_id: "other" }), verifier())).toBeNull();
  });

  it("rejects a token from another user pool", async () => {
    expect(await authenticateCognitoToken(sign({ ...goodClaims, iss: ISSUER + "x" }), verifier())).toBeNull();
  });

  it("rejects a token signed with a different key", async () => {
    const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
    expect(await authenticateCognitoToken(sign(goodClaims, other), verifier())).toBeNull();
  });

  it("rejects garbage and missing bearer tokens", async () => {
    expect(await authenticateCognitoToken("not-a-jwt", verifier())).toBeNull();
    const none = new Request("https://x.test/", {});
    expect(await authenticateCognitoRequest(none, verifier())).toBeNull();
  });

  it("reads the Authorization header", async () => {
    const req = new Request("https://x.test/", { headers: { authorization: `Bearer ${sign(goodClaims)}` } });
    expect((await authenticateCognitoRequest(req, verifier()))?.subject).toBe("user-123");
  });
});

describe("selectAuthProvider", () => {
  const clerk = { CLERK_SECRET_KEY: "s", CLERK_PUBLISHABLE_KEY: "p" };
  const cognito = { COGNITO_USER_POOL_ID: POOL, COGNITO_CLIENT_ID: CLIENT };

  it("is none when nothing is configured", () => expect(selectAuthProvider({})).toBe("none"));
  it("keeps Clerk when it is the only one", () => expect(selectAuthProvider(clerk)).toBe("clerk"));
  it("uses Cognito when it is the only one", () => expect(selectAuthProvider(cognito)).toBe("cognito"));
  it("honours AUTH_PROVIDER when both are set", () => {
    expect(selectAuthProvider({ ...clerk, ...cognito, AUTH_PROVIDER: "cognito" })).toBe("cognito");
    expect(selectAuthProvider({ ...clerk, ...cognito, AUTH_PROVIDER: "clerk" })).toBe("clerk");
  });
  it("never falls back silently when the requested provider is incomplete", () => {
    expect(selectAuthProvider({ ...clerk, AUTH_PROVIDER: "cognito" })).toBe("none");
    expect(selectAuthProvider({ ...cognito, AUTH_PROVIDER: "bogus" })).toBe("none");
  });
});
