// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { bankTimer, elapsedHours } from "@/lib/task-timer.server";

vi.mock("@/integrations/postgres/client.server", () => ({ getPool: vi.fn() }));
import { claimPlannedAlert } from "@/lib/planned-alert.server";

type Q = { sql: string; args: unknown[] };
function fakeClient(rows: (q: Q) => unknown[]) {
  const calls: Q[] = [];
  return {
    calls,
    query: vi.fn(async (sql: string, args: unknown[] = []) => {
      calls.push({ sql, args });
      return { rows: rows({ sql, args }), rowCount: 0 };
    }),
  };
}

describe("bankTimer endAt (auto-pause does not count the idle wait)", () => {
  it("credits only up to endAt and records ended_by", async () => {
    const start = "2026-12-15T04:00:00.000Z";
    const end = "2026-12-15T06:00:00.000Z"; // plan reached after 2h
    const client = fakeClient(({ sql }) =>
      sql.includes("generate_series") ? [{ work_date: "2026-12-15", hrs: 2 }] : [],
    );
    const hrs = await bankTimer(client as never, {
      taskId: "t",
      userId: "u",
      startedAt: start,
      endAt: end,
      endedBy: "auto-pause",
    });
    expect(hrs).toBe(2);
    const insert = client.calls.find((c) => c.sql.includes("INSERT INTO public.task_worklogs"))!;
    expect(insert.args).toEqual(["t", "u", "2026-12-15", 2, start, end, "auto-pause"]);
  });

  it("defaults to now / 'manual' when no endAt", async () => {
    const start = new Date(Date.now() - 3600_000).toISOString();
    const client = fakeClient(({ sql }) =>
      sql.includes("generate_series") ? [{ work_date: "2026-12-15", hrs: 1 }] : [],
    );
    await bankTimer(client as never, { taskId: "t", userId: "u", startedAt: start });
    const insert = client.calls.find((c) => c.sql.includes("INSERT INTO public.task_worklogs"))!;
    expect(insert.args[5]).toBeNull();
    expect(insert.args[6]).toBe("manual");
  });

  it("elapsedHours honours an explicit end", () => {
    expect(elapsedHours("2026-12-15T04:00:00Z", Date.parse("2026-12-15T05:30:00Z"))).toBe(1.5);
  });
});

describe("claimPlannedAlert", () => {
  it("returns claimed when the atomic update wins", async () => {
    const client = fakeClient(({ sql }) =>
      sql.startsWith("UPDATE") ? [{ planned_alert_at: "a", auto_pause_at: "b" }] : [],
    );
    expect(await claimPlannedAlert(client as never, "t", "u")).toEqual({
      state: "claimed",
      planned_alert_at: "a",
      auto_pause_at: "b",
    });
    expect(client.calls[0].args).toEqual(["t", "u", 5]);
  });

  it("returns pending when another tab / the sweeper already claimed", async () => {
    const client = fakeClient(({ sql }) =>
      sql.startsWith("UPDATE")
        ? []
        : [{ eligible: true, planned_alert_at: "a", auto_pause_at: "b", due_in_ms: -5 }],
    );
    expect((await claimPlannedAlert(client as never, "t")).state).toBe("pending");
  });

  it("returns not_due with the wait when the plan is not reached yet (client clock ahead)", async () => {
    const client = fakeClient(({ sql }) =>
      sql.startsWith("UPDATE")
        ? []
        : [{ eligible: true, planned_alert_at: null, auto_pause_at: null, due_in_ms: 1500.2 }],
    );
    expect(await claimPlannedAlert(client as never, "t")).toEqual({
      state: "not_due",
      dueInMs: 1501,
    });
  });

  it("returns not_applicable when paused / completed / no plan / already over plan", async () => {
    const client = fakeClient(({ sql }) =>
      sql.startsWith("UPDATE")
        ? []
        : [{ eligible: false, planned_alert_at: null, auto_pause_at: null, due_in_ms: null }],
    );
    expect((await claimPlannedAlert(client as never, "t")).state).toBe("not_applicable");
  });
});
