// @vitest-environment node
import { generateKeyPairSync, pbkdf2Sync, randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password.server";
import { signAccessToken, verifyAccessToken } from "@/lib/auth/tokens.server";
import { verifyBackendJwt } from "@/integrations/backend/jwt.server";

const newKey = () => generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
const user = { id: "ec180121-f5d9-4de0-b4b6-5a57bb4e30d3", email: "a@x.test", name: "Ann" };

// Generous timeout: hashing is slow on purpose, more so when all test files run at once.
describe("passwords", { timeout: 30_000 }, () => {
  it("accepts the right password and rejects others", async () => {
    const h = await hashPassword("correct horse");
    expect(await verifyPassword("correct horse", h)).toBe(true);
    expect(await verifyPassword("Correct horse", h)).toBe(false);
    expect(await hashPassword("correct horse")).not.toBe(h); // salted
  });

  it("verifies a hash in the form imported from Keycloak, including another iteration count", async () => {
    const salt = randomBytes(16);
    const hash = pbkdf2Sync("old-pass", salt, 1000, 64, "sha512");
    const stored = ["pbkdf2-sha512", 1000, salt.toString("base64"), hash.toString("base64")].join(
      "$",
    );
    expect(await verifyPassword("old-pass", stored)).toBe(true);
    expect(await verifyPassword("other", stored)).toBe(false);
  });

  it("never matches a missing or malformed hash", async () => {
    const malformed = ["", "x", "pbkdf2-sha512$0$a$b", "pbkdf2-sha512$1000$c2FsdA==$", "md5$1$a$b"];
    for (const bad of [null, undefined, ...malformed]) {
      expect(await verifyPassword("", bad)).toBe(false);
    }
  });

  it("applies the password rules", () => {
    expect(passwordProblem("short", "ann@x.test")).toMatch(/at least 10/);
    expect(passwordProblem("x".repeat(129), "ann@x.test")).toMatch(/at most/);
    expect(passwordProblem("Someone.Long", "someone.long@x.test")).toMatch(/email/);
    expect(passwordProblem("a good long one", "ann@x.test")).toBeNull();
  });
});

describe("access tokens", () => {
  const key = newKey();

  beforeAll(() => {
    process.env.BACKEND_MODE = "self";
    delete process.env.KEYCLOAK_INTERNAL_URL;
    const pem = key.export({ type: "pkcs8", format: "pem" });
    process.env.AUTH_JWT_PRIVATE_KEY = Buffer.from(pem).toString("base64");
  });

  const forge = (signer: Parameters<SignJWT["sign"]>[0], alg: string, iss = "operon", exp = "5m") =>
    new SignJWT({ role: "authenticated" })
      .setProtectedHeader({ alg })
      .setIssuer(iss)
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(exp)
      .sign(signer);

  it("round-trips the claims RLS and realtime need", async () => {
    const { token } = await signAccessToken(user, "s1");
    expect(await verifyBackendJwt(token)).toMatchObject({
      sub: user.id,
      email: user.email,
      role: "authenticated",
      sid: "s1",
    });
  });

  it("rejects another key, a symmetric algorithm, an expired token and a token from another issuer", async () => {
    await expect(verifyAccessToken(await forge(newKey(), "RS256"))).rejects.toThrow();
    await expect(verifyAccessToken(await forge(randomBytes(48), "HS256"))).rejects.toThrow();
    await expect(verifyAccessToken(await forge(key, "RS256", "operon", "-1m"))).rejects.toThrow();
    await expect(verifyBackendJwt(await forge(key, "RS256", "someone-else"))).rejects.toThrow(
      /"iss" claim/,
    );
  });
});
