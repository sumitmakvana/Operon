/** HTTP side of in-app auth: cookie, same-origin check, JSON input and error mapping (server-only). */
import type { z } from "zod";
import {
  AuthError,
  SESSION_SECONDS,
  type AccessGrant,
  type ClientInfo,
} from "./auth-service.server";

const COOKIE = "operon_session";
const COOKIE_PATH = "/api/auth"; // sent only to the auth endpoints, never with other requests
const MAX_BODY = 8 * 1024;

/**
 * Only Operon's own pages may call these endpoints. Browsers always send Origin on a POST. The host is
 * compared without the scheme because a TLS proxy may not forward the original one.
 */
function assertSameOrigin(request: Request) {
  try {
    if (new URL(request.headers.get("origin") ?? "").host === new URL(request.url).host) return;
  } catch {
    // missing or malformed Origin
  }
  throw new AuthError(403, "bad_origin", "Request blocked.");
}

export function readSessionCookie(request: Request): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim() || null;
  }
  return null;
}

function cookie(request: Request, value: string, maxAge: number): string {
  // Secure whenever the page itself is https (production). The LAN and local stacks are plain http.
  const secure = (request.headers.get("origin") ?? "").startsWith("https:") ? "; Secure" : "";
  return `${COOKIE}=${value}; Path=${COOKIE_PATH}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}
export const sessionCookie = (request: Request, token: string) =>
  cookie(request, token, SESSION_SECONDS);
export const clearedCookie = (request: Request) => cookie(request, "", 0);

/**
 * The client address is used for rate limiting only when TRUST_PROXY=1, i.e. a proxy in front of the
 * app appends the real one. Otherwise everybody may share one address (or could fake it).
 */
export function clientInfo(request: Request): ClientInfo {
  const hops = process.env.TRUST_PROXY === "1" ? request.headers.get("x-forwarded-for") : null;
  return {
    ip: hops?.split(",").pop()?.trim() || null,
    userAgent: request.headers.get("user-agent"),
  };
}

export function json(body: unknown, init: { status?: number; cookie?: string } = {}): Response {
  const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
  if (init.cookie) headers.set("set-cookie", init.cookie);
  return new Response(JSON.stringify(body), { status: init.status ?? 200, headers });
}

export const grantBody = (g: AccessGrant) => ({
  access_token: g.accessToken,
  expires_in: g.expiresIn,
  user: g.user,
});

export async function readJson<S extends z.ZodTypeAny>(
  request: Request,
  schema: S,
): Promise<z.infer<S>> {
  const bad = () => new AuthError(400, "bad_request", "Please check the form and try again.");
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) throw bad();
  const text = await request.text();
  if (text.length > MAX_BODY) throw bad();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw bad();
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw bad();
  return parsed.data;
}

/** Wrap a POST handler: same-origin check, expected errors as JSON, unexpected ones logged and hidden. */
export function authRoute(handler: (request: Request) => Promise<Response>) {
  return async ({ request }: { request: Request }): Promise<Response> => {
    try {
      assertSameOrigin(request);
      return await handler(request);
    } catch (err) {
      if (err instanceof AuthError) {
        const endsSession = err.code === "no_session" || err.code === "deactivated";
        return json(
          { error: err.message, code: err.code },
          { status: err.status, cookie: endsSession ? clearedCookie(request) : undefined },
        );
      }
      console.error("[auth] request failed:", err);
      return json(
        { error: "Something went wrong. Please try again.", code: "server_error" },
        { status: 500 },
      );
    }
  };
}
