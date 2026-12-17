/**
 * Password hashing (server-only).
 *
 * Same algorithm and cost as the hashes imported from Keycloak (PBKDF2-HMAC-SHA512, 210,000
 * iterations, the OWASP recommendation), so imported and new passwords are verified the same way.
 */
import { pbkdf2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(pbkdf2);
const ITERATIONS = 210_000;
const KEY_BYTES = 64;

export const MIN_PASSWORD_LENGTH = 10;
const MAX_PASSWORD_LENGTH = 128;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, ITERATIONS, KEY_BYTES, "sha512");
  return `pbkdf2-sha512$${ITERATIONS}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

// Valid shape, matches no password. Unknown emails are checked against it so they take as long as real ones.
const DUMMY_HASH = `pbkdf2-sha512$${ITERATIONS}$${randomBytes(16).toString("base64")}$${randomBytes(KEY_BYTES).toString("base64")}`;

/** Verify a password. A missing or malformed hash never matches, but costs the same time. */
export async function verifyPassword(
  password: string,
  stored: string | null | undefined,
): Promise<boolean> {
  const parts = (stored ?? "").split("$");
  const iterations = Number(parts[1]);
  const usable =
    parts.length === 4 &&
    parts[0] === "pbkdf2-sha512" &&
    Number.isInteger(iterations) &&
    iterations > 0 &&
    Buffer.from(parts[3], "base64").length === KEY_BYTES;
  const [, iter, salt, hash] = usable ? parts : DUMMY_HASH.split("$");
  const actual = await derive(
    password,
    Buffer.from(salt, "base64"),
    Number(iter),
    KEY_BYTES,
    "sha512",
  );
  return timingSafeEqual(actual, Buffer.from(hash, "base64")) && usable;
}

/** Why a new password is not acceptable, or null when it is fine. */
export function passwordProblem(password: string, email: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH)
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password.length > MAX_PASSWORD_LENGTH)
    return `Use at most ${MAX_PASSWORD_LENGTH} characters.`;
  const p = password.toLowerCase();
  if (p === email.toLowerCase() || p === email.toLowerCase().split("@")[0]) {
    return "Your password can't be your email address.";
  }
  return null;
}
