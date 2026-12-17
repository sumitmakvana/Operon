import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The browser auth module against a scripted /api/auth. Each test loads a fresh copy ("page load").
type Auth = typeof import("@/integrations/backend/auth");
let m: Auth;
let calls: string[];
let reply: Record<string, () => Response | Promise<Response>>;

const res = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
const grant = (id = "u1", token = "t1") =>
  res(200, { access_token: token, expires_in: 900, user: { id, email: `${id}@x.test`, name: id } });
const load = async () => {
  vi.resetModules();
  m = await import("@/integrations/backend/auth");
};
const token = async () => (await import("@/integrations/backend/access-token")).getAccessToken();

beforeEach(async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.clear();
  calls = [];
  reply = { token: () => grant(), login: () => grant(), logout: () => res(200) };
  globalThis.fetch = vi.fn(async (url: string) => {
    const name = String(url).replace("/api/auth/", "");
    calls.push(name);
    return reply[name]();
  }) as never;
  await load();
});
afterEach(() => vi.useRealTimers());

describe("browser auth", () => {
  it("restores the session once for many callers and stores no token", async () => {
    localStorage.setItem("kc_token", "old");
    const all = await Promise.all([m.auth.getSession(), m.auth.getUser(), m.freshAccessToken()]);
    expect(all[0].data.session?.user.id).toBe("u1");
    expect(all[2]).toBe("t1");
    expect(calls).toEqual(["token"]);
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/t1|kc_token/);
  });

  it("is signed out when the server says so", async () => {
    reply.token = () => res(401);
    expect((await m.auth.getSession()).data.session).toBeNull();
  });

  it("renews before expiry, keeps the user object, and reports only TOKEN_REFRESHED", async () => {
    const events: string[] = [];
    m.auth.onAuthStateChange((e) => void events.push(e));
    const before = (await m.auth.getUser()).data.user;
    reply.token = () => grant("u1", "t2");
    await vi.advanceTimersByTimeAsync(12 * 60_000);
    expect(await token()).toBe("t2");
    expect((await m.auth.getUser()).data.user).toBe(before);
    expect(events).toEqual(["SIGNED_IN", "TOKEN_REFRESHED"]);
    expect(calls).toHaveLength(2);
  });

  it("a network failure or server error does not sign anybody out; a refusal does", async () => {
    const events: string[] = [];
    m.auth.onAuthStateChange((e) => void events.push(e));
    await m.auth.getSession();
    reply.token = () => Promise.reject(new TypeError("offline"));
    await vi.advanceTimersByTimeAsync(12 * 60_000);
    reply.token = () => res(500);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(events).toEqual(["SIGNED_IN"]);
    reply.token = () => res(401);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(events).toEqual(["SIGNED_IN", "SIGNED_OUT"]);
    expect(await token()).toBeNull();
  });

  it("signs in, and returns the server's message when refused", async () => {
    reply.token = () => res(401);
    reply.login = () => res(401, { error: "Invalid email or password." });
    const bad = await m.auth.signInWithPassword({ email: "a", password: "b" });
    expect(bad.error?.message).toBe("Invalid email or password.");
    reply.login = () => grant("u1", "t9");
    const good = await m.auth.signInWithPassword({ email: "a", password: "b" });
    expect(good.data.session?.access_token).toBe("t9");
  });

  it("an offline sign-out is finished on the next page load instead of signing back in", async () => {
    await m.auth.getSession();
    reply.logout = () => Promise.reject(new TypeError("offline"));
    expect((await m.auth.signOut()).error).toBeTruthy();
    expect(await token()).toBeNull();

    reply.logout = () => res(200);
    calls = [];
    await load();
    expect((await m.auth.getSession()).data.session).toBeNull();
    expect(calls).toEqual(["logout"]);
  });

  it("ignores a renewal that answers after the user signed out", async () => {
    await m.auth.getSession();
    let answer!: (r: Response) => void;
    reply.token = () => new Promise<Response>((r) => (answer = r));
    await vi.advanceTimersByTimeAsync(12 * 60_000);
    await m.auth.signOut();
    answer(grant("u1", "late"));
    await vi.advanceTimersByTimeAsync(10);
    expect(await token()).toBeNull();
  });
});
