/** "Pending / Unlogged" is always the caller's own, for members and managers alike. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";

const ME = "11111111-1111-4111-8111-111111111111";
const TASK = "22222222-2222-4222-8222-222222222222";

const db = vi.hoisted(() => ({
  calls: [] as Array<{ sql: string; params: unknown[] }>,
  /** Rows the ownership check / list returns. */
  own: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/integrations/postgres/query.server", () => ({
  withUser: async (_u: string, fn: (c: unknown) => Promise<unknown>) =>
    fn({
      query: async (sql: string, params: unknown[] = []) => {
        db.calls.push({ sql: sql.replace(/\s+/g, " ").trim(), params });
        return { rows: /^SELECT/.test(sql.trim()) ? db.own : [] };
      },
    }),
}));
vi.mock("@/hooks/use-realtime-refresh", () => ({ useRealtimeRefresh: () => {} }));

import { UnloggedHoursDrawer } from "@/components/UnloggedHoursDrawer";
import { listMyUnloggedTasksFn, logMyUnloggedHoursFn } from "@/services/unlogged-hours.functions";

const save = (data: { hours: number; noHours: boolean }) =>
  logMyUnloggedHoursFn({ data: { taskId: TASK, ...data } } as never);
const writes = () => db.calls.filter((c) => /^(UPDATE|INSERT)/.test(c.sql));

beforeEach(() => {
  db.calls.length = 0;
  db.own = [];
});

describe("ownership", () => {
  it("lists only tasks assigned to the caller", async () => {
    await listMyUnloggedTasksFn();
    expect(db.calls[0].sql).toMatch(/t\.assigned_to = \$1/);
    expect(db.calls[0].params[1]).toBe("2026-12-01");
  });

  it("refuses to save on a task that is not the caller's own unlogged task", async () => {
    await expect(save({ hours: 3, noHours: false })).rejects.toThrow("not one of your unlogged tasks");
    expect(db.calls[0].sql).toMatch(/t\.assigned_to = \$1 .*AND t\.id = \$3 FOR UPDATE/);
    expect(writes()).toEqual([]);
  });

  it("saves typed hours and an EOD entry on your own task", async () => {
    db.own = [{ id: TASK }];
    await save({ hours: 3, noHours: false });
    expect(writes().map((c) => c.sql.split(" ")[0])).toEqual(["UPDATE", "INSERT"]);
    expect(writes()[0].params[0]).toBe(3);
  });

  it("'No hours logged' records the answer without touching the task's hours", async () => {
    db.own = [{ id: TASK }];
    await save({ hours: 0, noHours: true });
    expect(writes().map((c) => c.sql.split(" ")[0])).toEqual(["INSERT"]);
  });

  it("needs hours or 'No hours logged'", async () => {
    await expect(save({ hours: 0, noHours: false })).rejects.toThrow("Please enter logged hours");
  });
});

describe("visibility", () => {
  const show = () =>
    render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
        createElement(UnloggedHoursDrawer, { userId: ME }),
      ),
    );

  it("a person with nothing pending sees no badge at all", async () => {
    const { container } = show();
    await new Promise((r) => setTimeout(r, 20));
    expect(container).toBeEmptyDOMElement();
  });

  it("a person with pending tasks sees the badge with their count", async () => {
    db.own = [{ id: TASK, task_code: "T-1", task_name: "Mine", day: "2026-12-10" }];
    show();
    expect(await screen.findByRole("button", { name: /Pending \/ Unlogged \(1\)/ })).toBeInTheDocument();
  });
});
