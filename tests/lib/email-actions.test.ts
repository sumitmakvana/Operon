import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  task: undefined as Record<string, unknown> | undefined,
  active: true,
  alreadyLater: false,
  holiday: "",
  carriedTo: undefined as unknown,
  failWrites: false,
  writes: [] as string[],
  asUser: [] as string[],
}));

const query = vi.hoisted(() => async (sql: string, params: unknown[] = []) => {
  const s = sql.replace(/\s+/g, " ").trim();
  if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(s)) return { rows: [] };
  if (/LEFT JOIN public\.profiles/.test(s))
    return { rows: db.task ? [{ ...db.task, is_active: db.active }] : [] };
  if (/^SELECT assigned_to, status.* FOR UPDATE$/.test(s))
    return { rows: [{ ...db.task, already_later: db.alreadyLater }] };
  if (/^SELECT started_at::text AS started_at, system_hours/.test(s))
    return { rows: [{ started_at: db.task?.started_at ?? null, system_hours: db.task?.system_hours ?? 0 }] };
  if (/FROM public\.work_settings/.test(s)) return { rows: [{ workdays: [1, 2, 3, 4, 5] }] };
  if (/FROM public\.holiday_calendar/.test(s))
    return { rows: params[0] === db.holiday ? [{ label: "Office Holiday" }] : [] };
  if (/^(UPDATE|INSERT)|carry_task_forward/.test(s)) {
    if (db.failWrites) throw new Error("db down");
    db.writes.push(s);
    if (/carry_task_forward/.test(s)) db.carriedTo = params[1];
    if (/status = 'Completed'/.test(s)) db.task!.status = "Completed";
    return { rows: [] };
  }
  throw new Error(`unexpected SQL: ${s}`);
});

vi.mock("@/integrations/postgres/client.server", () => ({
  getPool: () => ({ query, connect: async () => ({ query, release: () => {} }) }),
}));
vi.mock("@/integrations/postgres/query.server", () => ({
  withUser: async (userId: string, fn: (c: unknown) => unknown) => {
    db.asUser.push(userId);
    return fn({ query });
  },
}));
vi.mock("@/lib/task-start.server", () => ({
  startTaskForUser: vi.fn(async (_u: string, taskId: string) => {
    db.writes.push("start");
    return { result: "started", message: "", taskId };
  }),
}));

import { emailActionHandlers } from "@/lib/email-actions.server";
import {
  EMAIL_ACTION_PATHS,
  signPushAction,
  verifyPushAction,
  type EmailAction,
} from "@/lib/push-action-token.server";
import { getUncompletedEodTasksHtml, getUnstartedTasksNudgeHtml } from "@/services/email-templates";
import type { Task } from "@/lib/types";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "33333333-3333-4333-8333-333333333333";
const TASK = "22222222-2222-4222-8222-222222222222";
const ORIGIN = "https://operon.test";
const ACTIONS: EmailAction[] = ["email-start", "email-complete", "email-carry"];

const get = (action: EmailAction, search: string) =>
  emailActionHandlers(action).GET({
    request: new Request(`${ORIGIN}${EMAIL_ACTION_PATHS[action]}?${search}`),
  });
const post = (action: EmailAction, fields: Record<string, string>) =>
  emailActionHandlers(action).POST({
    request: new Request(`${ORIGIN}${EMAIL_ACTION_PATHS[action]}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    }),
  });
const sign = (action: EmailAction, user = USER) => signPushAction(user, TASK, action)!;

beforeEach(() => {
  vi.stubEnv("PUSH_ACTION_SECRET", "test-secret");
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(db, {
    task: {
      assigned_to: USER,
      status: "In Progress",
      version: 3,
      task_code: "T-1",
      task_name: `<img src=x> & "quotes"`,
    },
    active: true,
    alreadyLater: false,
    failWrites: false,
    writes: [],
    asUser: [],
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe.each(ACTIONS)("email action link: %s", (action) => {
  it("GET shows a confirmation form and changes nothing, however often it is opened", async () => {
    const token = sign(action);
    for (let i = 0; i < 3; i++) {
      const res = await get(action, `token=${token}`);
      const html = await res.text();
      expect(res.status).toBe(200);
      expect(html).toContain(`<form method="post" action="${EMAIL_ACTION_PATHS[action]}">`);
      expect(html).toContain(token);
      expect(html).not.toContain("<img");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("x-frame-options")).toBe("DENY");
    }
    expect(db.writes).toEqual([]);
    expect((await post(action, { token })).status).toBe(200);
    expect(db.writes.length).toBeGreaterThan(0);
  });

  it("works once", async () => {
    const token = sign(action);
    await post(action, { token });
    const writes = db.writes.length;
    expect((await post(action, { token })).status).toBe(409);
    expect((await get(action, `token=${token}`)).status).toBe(409);
    expect(db.writes).toHaveLength(writes);
  });

  it("refuses old taskId + userId links", async () => {
    const res = await get(action, `taskId=${TASK}&userId=${USER}`);
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("This link has expired");
    expect((await post(action, { taskId: TASK, userId: USER })).status).toBe(400);
    expect(db.writes).toEqual([]);
  });

  it("refuses altered, expired and other-action tokens", async () => {
    const [body, sig] = sign(action).split(".");
    const claims = JSON.parse(Buffer.from(body, "base64url").toString());
    const forged = Buffer.from(JSON.stringify({ ...claims, u: OTHER })).toString("base64url");
    vi.useFakeTimers({ now: Date.now() - 25 * 3600_000 });
    const expired = sign(action);
    vi.useRealTimers();
    const bad = [
      `${forged}.${sig}`,
      expired,
      signPushAction(USER, TASK, "start")!,
      ...ACTIONS.filter((a) => a !== action).map((a) => sign(a)),
    ];
    for (const token of bad) {
      expect((await get(action, `token=${token}`)).status).toBe(400);
      expect((await post(action, { token })).status).toBe(400);
    }
    expect(db.writes).toEqual([]);
  });

  it("re-checks assignment without revealing the task to a former assignee", async () => {
    db.task!.assigned_to = OTHER;
    const res = await post(action, { token: sign(action) });
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain("T-1");
    db.task!.assigned_to = USER;
    db.active = false;
    expect((await post(action, { token: sign(action) })).status).toBe(403);
    expect(db.writes).toEqual([]);
  });

  it.each(["Completed", "In Review"])("leaves a task that is %s alone", async (status) => {
    db.task!.status = status;
    expect(await (await get(action, `token=${sign(action)}`)).text()).not.toContain("<form");
    await post(action, { token: sign(action) });
    expect(db.writes).toEqual([]);
  });
});

describe("email action details", () => {
  it("carries forward as the token's user", async () => {
    await post("email-carry", { token: sign("email-carry"), userId: OTHER });
    expect(db.asUser).toEqual([USER]);
    expect(db.writes[0]).toContain("carry_task_forward");
  });

  it("skips the weekend and company holidays", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-20T10:00:00Z"), toFake: ["Date"] }); // a Friday
    db.holiday = "2026-11-23";
    await post("email-carry", { token: sign("email-carry") });
    expect(db.carriedTo).toBe("2026-11-24");
  });

  it("does not pull a later due date back", async () => {
    db.alreadyLater = true;
    const res = await post("email-carry", { token: sign("email-carry") });
    expect(await res.text()).toContain("Nothing to carry forward");
    expect(db.writes).toEqual([]);
  });

  it("can be retried after a database error", async () => {
    const token = sign("email-complete");
    db.failWrites = true;
    expect((await post("email-complete", { token })).status).toBe(500);
    db.failWrites = false;
    expect((await post("email-complete", { token })).status).toBe(200);
  });

  it("does not let an email token start a task through the push endpoint", () => {
    expect(verifyPushAction(sign("email-start"))).toBeNull();
  });
});

describe("links in the emails", () => {
  const tasks = [{ id: TASK, task_code: "T-1", task_name: "Demo", status: "To Do" }] as Task[];
  const actionLinks = (html: string) => html.match(/\/api\/public\/actions\/[^"]+/g) ?? [];

  it("carry a valid token and no ids", () => {
    const links = [
      ...actionLinks(getUncompletedEodTasksHtml(USER, tasks, ORIGIN)),
      ...actionLinks(getUnstartedTasksNudgeHtml(USER, tasks, ORIGIN)),
    ];
    expect(links).toHaveLength(3);
    for (const link of links) {
      const url = new URL(link, ORIGIN);
      expect([...url.searchParams.keys()]).toEqual(["token"]);
      const action = ACTIONS.find((a) => EMAIL_ACTION_PATHS[a] === url.pathname)!;
      expect(verifyPushAction(url.searchParams.get("token"), action)).toMatchObject({
        u: USER,
        t: TASK,
      });
    }
  });

  it("are left out when signing is off or the email goes to someone else", () => {
    const opts = { actionLinks: false };
    expect(actionLinks(getUncompletedEodTasksHtml(USER, tasks, ORIGIN, opts))).toEqual([]);
    expect(actionLinks(getUnstartedTasksNudgeHtml(USER, tasks, ORIGIN, opts))).toEqual([]);
    vi.stubEnv("PUSH_ACTION_SECRET", "");
    vi.stubEnv("CRON_SECRET", "");
    expect(actionLinks(getUncompletedEodTasksHtml(USER, tasks, ORIGIN))).toEqual([]);
    expect(actionLinks(getUnstartedTasksNudgeHtml(USER, tasks, ORIGIN))).toEqual([]);
  });
});
