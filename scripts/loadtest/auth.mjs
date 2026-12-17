// Shared sign-in for the load-test scripts: the same login the browser uses (POST /api/auth/login).
export const APP = process.env.APP_URL || "http://localhost:7050";

export async function signIn(email, password) {
  const r = await fetch(`${APP}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: APP },
    body: JSON.stringify({ email, password }),
  });
  const j = await r.json().catch(() => ({}));
  const m = (r.headers.getSetCookie?.() ?? []).join(";").match(/operon_session=([^;]+)/);
  if (!r.ok || !m) throw new Error(`login failed for ${email} (HTTP ${r.status}) ${j.message ?? j.error ?? ""}`);
  return { session: m[1], access_token: j.access_token };
}

/** Cookie to give a Playwright context so the page starts signed in. */
export const sessionCookie = (session) => ({ name: "operon_session", value: session, url: `${APP}/api/auth` });
