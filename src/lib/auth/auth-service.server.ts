/**
 * In-app authentication (server-only): sign-in, sessions, password reset and invites.
 *
 * A session is an opaque random token in an HttpOnly cookie; only its SHA-256 is stored. The browser
 * exchanges it for a short-lived access token, so deleting the row ends access within
 * ACCESS_TOKEN_SECONDS.
 */
import { createHash, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { getPool } from "@/integrations/postgres/client.server";
import { hashPassword, passwordProblem, verifyPassword } from "./password.server";
import { signAccessToken, type TokenUser } from "./tokens.server";

/** Same lifetime as the Keycloak session it replaces. */
export const SESSION_SECONDS = Math.round(Number(process.env.AUTH_SESSION_HOURS || 12) * 3600);
const RESET_MINUTES = 60;
const INVITE_DAYS = 7;
const MAX_RESETS_PER_HOUR = 3;
const ATTEMPT_WINDOW_MINUTES = 15;
const MAX_FAILURES_PER_EMAIL = 10;
const MAX_FAILURES_PER_IP = 50;

/** An expected failure whose message is safe to show to the user. */
export class AuthError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface ClientInfo {
  ip: string | null;
  userAgent: string | null;
}
export interface AccessGrant {
  accessToken: string;
  expiresIn: number;
  user: TokenUser;
}

const normalizeEmail = (email: string) => email.trim().toLowerCase();
const newToken = () => randomBytes(32).toString("base64url");
const sha256 = (v: string) => createHash("sha256").update(v).digest();

const deactivated = () =>
  new AuthError(
    403,
    "deactivated",
    "Your account has been deactivated. Please contact your administrator.",
  );
const badLogin = () => new AuthError(401, "invalid_credentials", "Invalid email or password.");
const noSession = () =>
  new AuthError(401, "no_session", "Your session has ended. Please sign in again.");

async function inTransaction<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await getPool().connect();
  try {
    await c.query("BEGIN");
    const out = await fn(c);
    await c.query("COMMIT");
    return out;
  } catch (err) {
    await c.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    c.release();
  }
}

/**
 * Check a password with brute-force protection. The attempt is recorded as failed BEFORE the password
 * is checked, so parallel guesses cannot slip under the limit. Attempts refused by the limit do not
 * count, so the block always ends by itself.
 */
async function checkPassword(
  email: string,
  password: string,
  hash: string | null,
  ip: string | null,
) {
  const db = getPool();
  const { rows } = await db.query<{ id: string }>(
    "INSERT INTO auth.login_attempts (email, ip) VALUES ($1, $2) RETURNING id",
    [email, ip],
  );
  const attempt = rows[0].id;
  const { rows: counts } = await db.query<{ by_email: number; by_ip: number }>(
    `SELECT
       (SELECT count(*)::int FROM auth.login_attempts a
         WHERE a.email = $1 AND a.outcome = 'failed' AND a.at > now() - make_interval(mins => $3)
           AND a.at > COALESCE((SELECT max(at) FROM auth.login_attempts ok
                                 WHERE ok.email = $1 AND ok.outcome = 'ok'), '-infinity')) AS by_email,
       (SELECT count(*)::int FROM auth.login_attempts a
         WHERE a.ip = $2 AND a.outcome = 'failed' AND a.at > now() - make_interval(mins => $3)) AS by_ip`,
    [email, ip, ATTEMPT_WINDOW_MINUTES],
  );
  if (counts[0].by_email > MAX_FAILURES_PER_EMAIL || counts[0].by_ip > MAX_FAILURES_PER_IP) {
    await db.query("UPDATE auth.login_attempts SET outcome = 'blocked' WHERE id = $1", [attempt]);
    throw new AuthError(
      429,
      "too_many_attempts",
      `Too many sign-in attempts. Try again in ${ATTEMPT_WINDOW_MINUTES} minutes.`,
    );
  }
  if (!(await verifyPassword(password, hash))) return false;
  await db.query("UPDATE auth.login_attempts SET outcome = 'ok' WHERE id = $1", [attempt]);
  return true;
}

export async function login(
  input: { email: string; password: string },
  client: ClientInfo,
): Promise<AccessGrant & { sessionToken: string }> {
  const email = normalizeEmail(input.email);
  const db = getPool();
  const { rows } = await db.query<{
    id: string;
    hash: string | null;
    name: string;
    is_active: boolean;
  }>(
    `SELECT c.user_id AS id, c.password_hash AS hash, p.display_name AS name, p.is_active
       FROM auth.credentials c JOIN public.profiles p ON p.id = c.user_id
      WHERE c.email = $1`,
    [email],
  );
  const account = rows[0];
  if (!(await checkPassword(email, input.password, account?.hash ?? null, client.ip)) || !account) {
    throw badLogin();
  }
  // Only said after a correct password, so it does not reveal which accounts exist.
  if (!account.is_active) throw deactivated();

  const sessionToken = newToken();
  const { rows: created } = await db.query<{ id: string }>(
    `INSERT INTO auth.sessions (user_id, token_hash, expires_at, user_agent, ip)
     VALUES ($1, $2, now() + make_interval(secs => $3), $4, $5) RETURNING id`,
    [
      account.id,
      sha256(sessionToken),
      SESSION_SECONDS,
      client.userAgent?.slice(0, 300) ?? null,
      client.ip,
    ],
  );
  void cleanUp();
  const user = { id: account.id, email, name: account.name };
  const { token, expiresIn } = await signAccessToken(user, created[0].id);
  return { sessionToken, accessToken: token, expiresIn, user };
}

async function findSession(sessionToken: string | null) {
  if (!sessionToken) throw noSession();
  const { rows } = await getPool().query<{
    sid: string;
    id: string;
    email: string;
    name: string;
    hash: string | null;
    is_active: boolean;
  }>(
    `UPDATE auth.sessions s SET last_seen_at = now()
       FROM auth.credentials c JOIN public.profiles p ON p.id = c.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND c.user_id = s.user_id
      RETURNING s.id AS sid, c.user_id AS id, c.email, c.password_hash AS hash, p.display_name AS name, p.is_active`,
    [sha256(sessionToken)],
  );
  const s = rows[0];
  if (!s) throw noSession();
  if (!s.is_active) {
    await revokeUserSessions(s.id);
    throw deactivated();
  }
  return s;
}

/** Exchange the session cookie for a fresh access token. */
export async function issueAccessToken(sessionToken: string | null): Promise<AccessGrant> {
  const s = await findSession(sessionToken);
  const user = { id: s.id, email: s.email, name: s.name };
  const { token, expiresIn } = await signAccessToken(user, s.sid);
  return { accessToken: token, expiresIn, user };
}

export async function logout(sessionToken: string | null): Promise<void> {
  if (sessionToken) {
    await getPool().query("DELETE FROM auth.sessions WHERE token_hash = $1", [
      sha256(sessionToken),
    ]);
  }
}

/** Sign a user out everywhere (deactivation, admin action). */
export async function revokeUserSessions(userId: string): Promise<void> {
  await getPool().query("DELETE FROM auth.sessions WHERE user_id = $1", [userId]);
}

async function createOneTimeToken(
  c: Pick<PoolClient, "query">,
  userId: string,
  purpose: "reset" | "invite",
): Promise<string> {
  const token = newToken();
  await c.query(
    `INSERT INTO auth.one_time_tokens (token_hash, user_id, purpose, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(mins => $4))`,
    [sha256(token), userId, purpose, purpose === "reset" ? RESET_MINUTES : INVITE_DAYS * 24 * 60],
  );
  return token;
}

/**
 * Start a password reset. Returns null when no mail should be sent (unknown, deactivated, or too many
 * requests); the caller must answer identically in every case.
 */
export async function createPasswordReset(
  emailInput: string,
): Promise<{ email: string; name: string; token: string } | null> {
  const email = normalizeEmail(emailInput);
  return inTransaction(async (c) => {
    // Row lock: parallel requests for one account are counted one after another.
    const { rows } = await c.query<{ id: string; name: string; is_active: boolean }>(
      `SELECT c.user_id AS id, p.display_name AS name, p.is_active
         FROM auth.credentials c JOIN public.profiles p ON p.id = c.user_id
        WHERE c.email = $1 FOR UPDATE OF c`,
      [email],
    );
    const account = rows[0];
    if (!account?.is_active) return null;
    const { rows: recent } = await c.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM auth.one_time_tokens
        WHERE user_id = $1 AND purpose = 'reset' AND created_at > now() - interval '1 hour'`,
      [account.id],
    );
    if (recent[0].n >= MAX_RESETS_PER_HOUR) return null;
    return { email, name: account.name, token: await createOneTimeToken(c, account.id, "reset") };
  });
}

async function storePassword(
  c: PoolClient,
  userId: string,
  password: string,
  keepSession: string | null,
) {
  await c.query(
    `UPDATE auth.credentials SET password_hash = $2, password_changed_at = now(), updated_at = now()
      WHERE user_id = $1`,
    [userId, await hashPassword(password)],
  );
  // A new password signs out every other device and voids every outstanding link.
  await c.query("DELETE FROM auth.sessions WHERE user_id = $1 AND id IS DISTINCT FROM $2::uuid", [
    userId,
    keepSession,
  ]);
  await c.query(
    "UPDATE auth.one_time_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL",
    [userId],
  );
}

/** Set a password from a reset or invite link. The link works once. */
export async function setPasswordWithToken(
  token: string,
  password: string,
): Promise<{ email: string }> {
  return inTransaction(async (c) => {
    const { rows } = await c.query<{ id: string; email: string; is_active: boolean }>(
      `UPDATE auth.one_time_tokens t SET used_at = now()
         FROM auth.credentials c JOIN public.profiles p ON p.id = c.user_id
        WHERE t.token_hash = $1 AND t.used_at IS NULL AND t.expires_at > now() AND c.user_id = t.user_id
        RETURNING c.user_id AS id, c.email, p.is_active`,
      [sha256(token)],
    );
    const account = rows[0];
    if (!account) {
      throw new AuthError(
        400,
        "invalid_link",
        "This link has expired or was already used. Request a new one.",
      );
    }
    if (!account.is_active) throw deactivated();
    // Thrown inside the transaction: a rejected password rolls back, so the link stays usable.
    const problem = passwordProblem(password, account.email);
    if (problem) throw new AuthError(400, "weak_password", problem);
    await storePassword(c, account.id, password, null);
    // Opening the link proves the person owns the mailbox.
    await c.query(
      "UPDATE auth.credentials SET email_verified_at = COALESCE(email_verified_at, now()) WHERE user_id = $1",
      [account.id],
    );
    // ...so failed guesses by someone else no longer block them.
    await c.query("DELETE FROM auth.login_attempts WHERE email = $1", [account.email]);
    return { email: account.email };
  });
}

/** Change the password of the signed-in user. Other devices are signed out; this one stays. */
export async function changePassword(
  sessionToken: string | null,
  input: { currentPassword: string; newPassword: string },
  client: ClientInfo,
): Promise<void> {
  const s = await findSession(sessionToken);
  if (!(await checkPassword(s.email, input.currentPassword, s.hash, client.ip))) {
    throw new AuthError(400, "wrong_password", "Your current password is not correct.");
  }
  const problem =
    input.newPassword === input.currentPassword
      ? "Choose a password you are not already using."
      : passwordProblem(input.newPassword, s.email);
  if (problem) throw new AuthError(400, "weak_password", problem);
  await inTransaction((c) => storePassword(c, s.id, input.newPassword, s.sid));
}

export type AppRole = "admin" | "manager" | "member";

/** A single-use link for choosing a password. "invite" = the account has no password yet. */
export interface AccountLink {
  kind: "invite" | "reset";
  email: string;
  name: string;
  token: string;
}

/**
 * Create an account that can sign in once its owner chooses a password (administrators only; the
 * caller checks that). The profile and role rows come from the trigger on auth.users.
 */
export async function inviteUser(input: {
  email: string;
  name: string;
  role: AppRole;
  managerId: string | null;
}): Promise<AccountLink & { id: string }> {
  const email = normalizeEmail(input.email);
  const name = input.name.trim();
  return inTransaction(async (c) => {
    const { rowCount: taken } = await c.query(
      `SELECT 1 FROM auth.credentials WHERE email = $1
       UNION ALL SELECT 1 FROM public.profiles WHERE lower(btrim(email)) = $1`,
      [email],
    );
    if (taken) throw new AuthError(409, "exists", "A user with this email already exists.");
    if (input.managerId) {
      const { rowCount } = await c.query(
        "SELECT 1 FROM public.profiles WHERE id = $1 AND is_active IS DISTINCT FROM false",
        [input.managerId],
      );
      if (!rowCount) throw new AuthError(400, "bad_manager", "Choose an active member as manager.");
    }
    const { rows } = await c.query<{ id: string }>(
      `INSERT INTO auth.users (id, email, raw_user_meta_data)
       VALUES (gen_random_uuid(), $1, jsonb_build_object('display_name', $2::text)) RETURNING id`,
      [email, name],
    );
    const id = rows[0].id;
    // The trigger gave the new user a profile and a default role; set what the administrator chose.
    await c.query("UPDATE public.profiles SET manager_id = $2 WHERE id = $1", [
      id,
      input.managerId,
    ]);
    await c.query("DELETE FROM public.user_roles WHERE user_id = $1", [id]);
    await c.query("INSERT INTO public.user_roles (user_id, role) VALUES ($1, $2)", [
      id,
      input.role,
    ]);
    await c.query("INSERT INTO auth.credentials (user_id, email) VALUES ($1, $2)", [id, email]);
    return { id, kind: "invite", email, name, token: await createOneTimeToken(c, id, "invite") };
  });
}

/** A fresh link for an existing user (administrators only): an invite until they have a password. */
export async function createLinkForUser(userId: string): Promise<AccountLink> {
  return inTransaction(async (c) => {
    const { rows } = await c.query<{
      email: string;
      has_password: boolean;
      name: string;
      is_active: boolean;
    }>(
      `SELECT c.email, c.password_hash IS NOT NULL AS has_password, p.display_name AS name, p.is_active
         FROM auth.credentials c JOIN public.profiles p ON p.id = c.user_id
        WHERE c.user_id = $1 FOR UPDATE OF c`,
      [userId],
    );
    const a = rows[0];
    if (!a) throw new AuthError(404, "not_found", "This user has no sign-in account.");
    if (!a.is_active) throw new AuthError(400, "inactive", "Reactivate this user first.");
    const kind = a.has_password ? "reset" : "invite";
    return { kind, email: a.email, name: a.name, token: await createOneTimeToken(c, userId, kind) };
  });
}

/** Best-effort removal of expired rows; runs after a sign-in. */
async function cleanUp(): Promise<void> {
  try {
    const db = getPool();
    await db.query("DELETE FROM auth.sessions WHERE expires_at < now()");
    await db.query("DELETE FROM auth.login_attempts WHERE at < now() - interval '1 day'");
    await db.query("DELETE FROM auth.one_time_tokens WHERE expires_at < now() - interval '1 day'");
  } catch (err) {
    console.warn("[auth] cleanup failed:", (err as Error).message);
  }
}
