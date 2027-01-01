import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * updateTaskFn saves a reassignment and notifies the new assignee in one transaction. This client models the
 * Postgres rule that matters: after a failed statement, everything fails until ROLLBACK TO SAVEPOINT, and a
 * COMMIT of an aborted transaction rolls back without raising an error.
 */
const T = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const db = vi.hoisted(() => ({ assignee: "", notifications: 0, failInsert: false }));

vi.mock("@/integrations/postgres/query.server", () => ({
  withUser: async (_userId: string, fn: (c: unknown) => Promise<unknown>) => {
    let work = { assignee: db.assignee, notifications: db.notifications };
    const savepoints = new Map<string, typeof work>();
    let aborted = false;
    const query = async (sql: string, params: unknown[] = []) => {
      const s = sql.replace(/\s+/g, " ").trim();
      const back = /^ROLLBACK TO SAVEPOINT (\w+)$/.exec(s);
      if (back) {
        const saved = savepoints.get(back[1]);
        if (!saved) throw new Error(`savepoint "${back[1]}" does not exist`);
        work = { ...saved };
        aborted = false;
        return { rows: [] };
      }
      if (aborted) throw new Error("current transaction is aborted");
      const save = /^SAVEPOINT (\w+)$/.exec(s);
      if (save) {
        savepoints.set(save[1], { ...work });
        return { rows: [] };
      }
      if (s.startsWith("RELEASE SAVEPOINT")) return { rows: [] };
      if (s.startsWith("SELECT assigned_to, started_at::text")) {
        return {
          rows: [
            { assigned_to: work.assignee, started_at: null, system_hours: 0, status: "To Do" },
          ],
        };
      }
      if (s.includes("public.reassign_task($1, $2)")) {
        work.assignee = params[1] as string;
        return {
          rows: [
            {
              id: T,
              task_code: "T-1",
              task_name: "x",
              status: "To Do",
              assigned_to: work.assignee,
            },
          ],
        };
      }
      if (s.startsWith("INSERT INTO public.notifications")) {
        if (db.failInsert) {
          aborted = true;
          throw new Error("new row violates row-level security policy");
        }
        work.notifications += 1;
        return { rows: [] };
      }
      throw new Error(`unexpected SQL: ${s.slice(0, 100)}`);
    };
    const out = await fn({ query });
    if (!aborted) Object.assign(db, work); // COMMIT; when aborted, a silent rollback
    return out;
  },
}));
vi.mock("@/lib/task-push.server", () => ({ pushTaskProgress: vi.fn() }));

import { updateTaskFn } from "@/services/tasks.functions";

// updateTaskFn skips notifications in "test" mode.
const env = import.meta.env as Record<string, unknown>;
const originalMode = env.MODE;
beforeAll(() => {
  env.MODE = "development";
});
afterAll(() => {
  env.MODE = originalMode;
});
beforeEach(() => {
  (globalThis as Record<string, unknown>).__test_user_id = ME;
  Object.assign(db, { assignee: ME, notifications: 0, failInsert: false });
});

const reassign = () => updateTaskFn({ data: { id: T, version: 1, patch: { assigned_to: OTHER } } });

describe("updateTaskFn: assignment notification", () => {
  it("saves the reassignment and the notification", async () => {
    await reassign();
    expect(db).toMatchObject({ assignee: OTHER, notifications: 1 });
  });

  it("keeps the reassignment when the notification insert fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    db.failInsert = true;
    await reassign();
    expect(db).toMatchObject({ assignee: OTHER, notifications: 0 });
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
