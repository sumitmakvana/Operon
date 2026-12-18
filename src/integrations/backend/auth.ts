/**
 * Browser side of in-app sign-in (server side: src/lib/auth, endpoints: /api/auth/*).
 *
 * Keeps the `supabase.auth`-like surface the app already uses. The session itself is an HttpOnly
 * cookie; this module exchanges it for a short-lived access token and renews that token before it
 * expires.
 */
import { accessTokenLifetime, getAccessToken, setAccessToken } from "./access-token";

const isBrowser = typeof window !== "undefined";
const RENEW_BEFORE_MS = 4 * 60_000;
const CHECK_EVERY_MS = 60_000;
/** Set while a sign-out has not reached the server yet, so a reload cannot sign the user back in. */
const PENDING_LOGOUT_KEY = "operon_pending_logout";
/** Written on sign-in/sign-out so other open tabs re-check their session. */
const CHANGED_KEY = "operon_auth_changed";

type AuthUser = {
  id: string;
  aud: string;
  role: string;
  email: string;
  email_confirmed_at: string;
  user_metadata: { display_name: string };
  app_metadata: Record<string, never>;
  created_at: string;
  updated_at: string;
};
type Grant = {
  access_token: string;
  expires_in: number;
  user: { id: string; email: string; name: string };
};
type Listener = (event: string, session: ReturnType<typeof currentSession>) => void | Promise<void>;

/** A request the server answered with an error; the message can be shown to the user. */
export class AuthRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const listeners = new Set<Listener>();
let user: AuthUser | null = null;
let initPromise: Promise<void> | null = null;
let renewal: Promise<void> | null = null;
/** Goes up on every sign-in and sign-out, so an older renewal still in flight is ignored. */
let epoch = 0;

function storage(action: (s: Storage) => void) {
  try {
    action(window.localStorage);
  } catch {
    // storage unavailable (private mode): only cross-tab sync and offline sign-out are affected
  }
}
function isLogoutPending(): boolean {
  let pending = false;
  storage((s) => (pending = s.getItem(PENDING_LOGOUT_KEY) !== null));
  return pending;
}
const tellOtherTabs = () => storage((s) => s.setItem(CHANGED_KEY, String(Date.now())));

async function post<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/auth/${path}`, {
      method: "POST",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach Operon. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new AuthRequestError(
      data?.error ?? "Something went wrong. Please try again.",
      res.status,
    );
  }
  return data as T;
}

function currentSession() {
  const token = getAccessToken();
  if (!token || !user) return null;
  return {
    access_token: token,
    token_type: "bearer" as const,
    expires_in: Math.round(accessTokenLifetime() / 1000),
    refresh_token: "", // the browser never sees it
    user,
  };
}

const emit = (event: string) => {
  const session = currentSession();
  listeners.forEach((cb) => void cb(event, session));
};

function accept(grant: Grant) {
  setAccessToken(grant.access_token, grant.expires_in);
  // Keep the same object while nothing changed: components use it as an effect dependency.
  if (user?.id === grant.user.id && user.email === grant.user.email) return;
  const now = new Date().toISOString();
  user = {
    id: grant.user.id,
    aud: "authenticated",
    role: "authenticated",
    email: grant.user.email,
    email_confirmed_at: now,
    user_metadata: { display_name: grant.user.name },
    app_metadata: {},
    created_at: now,
    updated_at: now,
  };
}

function clear() {
  epoch++;
  setAccessToken(null);
  user = null;
}

/** Get a new access token. Only a definite "no" from the server ends the session, never a network error. */
function renew(): Promise<void> {
  renewal ??= (async () => {
    const started = epoch;
    const before = user?.id ?? null;
    try {
      const grant = await post<Grant>("token");
      if (started !== epoch) return;
      if (before && before !== grant.user.id) {
        // Someone else signed in from another tab: nothing on this page may be reused.
        window.location.reload();
        return;
      }
      accept(grant);
      if (before) emit("TOKEN_REFRESHED");
    } catch (err) {
      if (started !== epoch) return;
      if (err instanceof AuthRequestError && (err.status === 401 || err.status === 403)) {
        clear();
        if (before) emit("SIGNED_OUT");
        return;
      }
      throw err;
    }
  })().finally(() => {
    renewal = null;
  });
  return renewal;
}

async function restore(): Promise<void> {
  // Left over from the Keycloak version.
  storage((s) => ["kc_token", "kc_refresh_token"].forEach((k) => s.removeItem(k)));
  if (isLogoutPending()) {
    await post("logout");
    storage((s) => s.removeItem(PENDING_LOGOUT_KEY));
    return;
  }
  // A short retry covers a restart of the server during a deploy.
  for (const delay of [500, 1500]) {
    try {
      return await renew();
    } catch {
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  await renew();
}

let watching = false;
function keepFresh() {
  if (watching) return;
  watching = true;
  const check = () => {
    if (user && accessTokenLifetime() < RENEW_BEFORE_MS) void renew().catch(() => {});
  };
  setInterval(check, CHECK_EVERY_MS);
  // Timers are suspended while the device sleeps or the tab is hidden.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") check();
  });
  window.addEventListener("storage", (e) => {
    if (e.key === CHANGED_KEY && user) void renew().catch(() => {});
  });
}

function init(): Promise<void> {
  initPromise ??= restore().then(keepFresh, (err) => {
    initPromise = null; // server unreachable: try again on the next call
    console.error("[auth] could not restore the session:", (err as Error).message);
  });
  return initPromise;
}

/** The access token, renewed first when it is about to expire. Null when signed out. */
export async function freshAccessToken(): Promise<string | null> {
  if (!isBrowser) return null;
  await init();
  if (user && accessTokenLifetime() < 30_000) await renew().catch(() => {});
  return getAccessToken();
}

/** Renew right away (e.g. when the mobile app returns from the background). */
export async function refreshSessionNow(): Promise<void> {
  if (!isBrowser || !user || accessTokenLifetime() >= RENEW_BEFORE_MS) return;
  await renew().catch(() => {});
}

export const auth = {
  signInWithPassword: async (args: { email: string; password: string }) => {
    try {
      const grant = await post<Grant>("login", { email: args.email, password: args.password });
      epoch++;
      storage((s) => s.removeItem(PENDING_LOGOUT_KEY));
      accept(grant);
      initPromise = Promise.resolve();
      keepFresh();
      tellOtherTabs();
      emit("SIGNED_IN");
      return { data: { session: currentSession() }, error: null };
    } catch (err) {
      return { data: { session: null }, error: err as Error };
    }
  },

  /** Ask for a reset link. Succeeds whether or not the account exists. */
  requestPasswordReset: (email: string) => post<{ ok: true }>("forgot-password", { email }),

  /** Choose a password with the token from a reset or invite link. Signs out every device. */
  setPassword: async (token: string, password: string) => {
    await post<{ ok: true }>("set-password", { token, password });
    clear();
    tellOtherTabs();
  },

  changePassword: (currentPassword: string, newPassword: string) =>
    post<{ ok: true }>("change-password", { currentPassword, newPassword }),

  signOut: async () => {
    if (!isBrowser) return { error: null, redirected: false };
    clear();
    storage((s) => s.setItem(PENDING_LOGOUT_KEY, "1"));
    let error: Error | null = null;
    try {
      await post("logout");
      storage((s) => s.removeItem(PENDING_LOGOUT_KEY));
      tellOtherTabs();
    } catch (err) {
      error = err as Error; // finished on the next page load
    }
    emit("SIGNED_OUT");
    return { error, redirected: false };
  },

  getSession: async () => {
    if (!isBrowser) return { data: { session: null }, error: null };
    await freshAccessToken();
    return { data: { session: currentSession() }, error: null };
  },

  getUser: async () => {
    const { data } = await auth.getSession();
    return { data: { user: data.session?.user ?? null }, error: null };
  },

  /** Every new subscriber is called once with the current state, then on each change. */
  onAuthStateChange: (cb: Listener) => {
    listeners.add(cb);
    if (isBrowser) {
      void init().then(() => {
        if (listeners.has(cb)) void cb(user ? "SIGNED_IN" : "SIGNED_OUT", currentSession());
      });
    }
    return { data: { subscription: { unsubscribe: () => void listeners.delete(cb) } } };
  },
};
