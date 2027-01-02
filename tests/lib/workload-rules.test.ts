import { describe, expect, it } from "vitest";
import type { Task } from "@/lib/types";
import {
  DEFAULT_LOAD_RULES,
  leaveToday,
  loadRulesFrom,
  loggedByDay,
  memberDay,
  taskDay,
  workingDaysBetween,
  type LoadContext,
  type LoadRules,
} from "@/lib/workload-rules";

// Wednesday
const TODAY = "2026-12-16";
const NOW = new Date(2026, 11, 16, 15, 0, 0).getTime();
const ctx = (
  rules: Partial<LoadRules> = {},
  holidays: string[] = [],
  today = TODAY,
): LoadContext => ({
  today,
  nowMs: NOW,
  rules: { ...DEFAULT_LOAD_RULES, ...rules },
  holidays: new Set(holidays),
});
let n = 0;
const task = (t: Partial<Task>): Task =>
  ({
    id: `t${++n}`,
    task_name: "T",
    assigned_to: "u",
    status: "To Do",
    start_date: TODAY,
    due_date: TODAY,
    planned_hours: 4,
    actual_hours: 0,
    system_hours: 0,
    started_at: null,
    worklogs: [],
    created_at: `${TODAY}T04:00:00Z`,
    ...t,
  }) as Task;
const log = (work_date: string, system_hours: number, user_id = "u") =>
  ({ work_date, system_hours, logged_hours: 0, user_id }) as never;
const here = { isOnLeave: false, isHalfDay: false };

describe("work that belongs to today", () => {
  it("due today: everything left; hours already logged still fill the day", () => {
    const d = taskDay(
      task({
        status: "In Progress",
        system_hours: 3,
        worklogs: [log("2026-12-15", 1), log(TODAY, 2)],
      }),
      ctx(),
    );
    expect(d).toMatchObject({ kind: "today", logged: 2, left: 1 });
  });

  it("several days: split over the working days left, without weekends and holidays", () => {
    // Wed, Thu, Fri, Mon
    expect(taskDay(task({ planned_hours: 16, due_date: "2026-12-21" }), ctx()).left).toBe(4);
    expect(
      taskDay(task({ planned_hours: 15, due_date: "2026-12-21" }), ctx({}, ["2026-12-18"])).left,
    ).toBe(5);
    expect(workingDaysBetween("2026-12-19", "2026-12-20", ctx())).toBe(1);
  });

  it("late: counted when in progress, shown apart when nobody started it, unless the setting says so", () => {
    const late = { due_date: "2026-12-10", start_date: "2026-12-09" };
    expect(taskDay(task({ ...late, status: "In Progress" }), ctx())).toMatchObject({
      kind: "today",
      left: 4,
    });
    expect(taskDay(task(late), ctx())).toMatchObject({ kind: "late", left: 0 });
    expect(taskDay(task(late), ctx({ countLateUnstarted: true }))).toMatchObject({
      kind: "today",
      left: 4,
    });
  });

  it("future, blocked, on hold and in review tasks add nothing", () => {
    expect(
      taskDay(task({ start_date: "2026-12-17", due_date: "2026-12-18" }), ctx()),
    ).toMatchObject({ kind: "later", left: 0 });
    for (const status of ["Blocked", "On Hold", "In Review"] as const) {
      expect(taskDay(task({ status }), ctx())).toMatchObject({ kind: "waiting", left: 0 });
    }
  });

  it("no planned hours: the default, marked as an estimate", () => {
    expect(taskDay(task({ planned_hours: null }), ctx())).toMatchObject({
      left: 1,
      estimated: true,
    });
    expect(taskDay(task({ planned_hours: 0 }), ctx({ defaultTaskHours: 2 }))).toMatchObject({
      left: 2,
      estimated: true,
    });
  });

  it("no due date: counted once in progress", () => {
    expect(taskDay(task({ due_date: null, start_date: null }), ctx()).kind).toBe("later");
    expect(
      taskDay(task({ due_date: null, start_date: null, status: "In Progress" }), ctx()).left,
    ).toBe(4);
  });

  it("a running timer moves hours from left to logged and keeps the total", () => {
    const started_at = new Date(NOW - 90 * 60_000).toISOString();
    expect(taskDay(task({ status: "In Progress", started_at }), ctx())).toMatchObject({
      logged: 1.5,
      left: 2.5,
    });
  });

  it("work past the plan counts as logged, never as negative time left", () => {
    expect(
      taskDay(task({ status: "In Progress", system_hours: 6, worklogs: [log(TODAY, 6)] }), ctx()),
    ).toMatchObject({ logged: 6, left: 0 });
  });

  it("another person's hours on the task are not this person's day", () => {
    expect(
      taskDay(task({ system_hours: 3, worklogs: [log(TODAY, 3, "other")] }), ctx()),
    ).toMatchObject({ logged: 0, left: 1 });
  });

  it("completed today keeps its hours; without a timer they are shared over its days", () => {
    const completed = { status: "Completed" as const, completed_at: new Date().toISOString() };
    const c = ctx({}, [], new Date().toISOString().slice(0, 10));
    const today = c.today;
    const start = (back: number) =>
      new Date(Date.parse(`${today}T00:00:00Z`) - back * 864e5).toISOString().slice(0, 10);
    const all = ctx({ workdays: [1, 2, 3, 4, 5, 6, 7] }, [], today);
    expect(
      taskDay(task({ ...completed, system_hours: 2, worklogs: [log(today, 2)] }), all),
    ).toMatchObject({ kind: "done", logged: 2 });
    expect(
      taskDay(task({ ...completed, actual_hours: 8, start_date: start(3) }), all),
    ).toMatchObject({ kind: "done", logged: 2 });
    expect(taskDay(task({ ...completed, completed_at: "2026-01-05T06:00:00Z" }), all).kind).toBe(
      "old",
    );
  });
});

describe("a person's day", () => {
  const load = (hours: number, leave = here, c = ctx()) =>
    memberDay([task({ planned_hours: hours })], leave, c);

  it("exactly 8h of 8h is full, not overloaded", () => {
    expect(load(8)).toMatchObject({ hours: 8, capacity: 8, pct: 100, status: "full" });
    expect(load(9)).toMatchObject({ pct: 113, status: "overloaded" });
    expect(load(6.4).status).toBe("full");
    expect(load(6)).toMatchObject({ pct: 75, status: "available" });
    expect(memberDay([], here, ctx())).toMatchObject({ pct: 0, status: "free" });
  });

  it("many tasks of later days do not overload today", () => {
    const tasks = Array.from({ length: 10 }, () =>
      task({ start_date: "2026-12-21", due_date: "2026-12-22", planned_hours: 8 }),
    );
    expect(memberDay(tasks, here, ctx()).status).toBe("free");
  });

  it("a blocked task is reported, not counted as overload", () => {
    const d = memberDay([task({ status: "Blocked" }), task({ planned_hours: 2 })], here, ctx());
    expect(d).toMatchObject({ hours: 2, status: "available" });
    expect(d.waiting).toHaveLength(1);
  });

  it("half day halves the hours; leave, holidays and days off have none", () => {
    expect(load(4, { isOnLeave: false, isHalfDay: true })).toMatchObject({
      capacity: 4,
      pct: 100,
      status: "full",
    });
    expect(load(4, { isOnLeave: true, isHalfDay: false })).toMatchObject({
      capacity: 0,
      pct: 0,
      status: "leave",
    });
    expect(load(4, here, ctx({}, [TODAY]))).toMatchObject({ capacity: 0, status: "off" });
    expect(load(4, here, ctx({ workdays: [1, 2] })).status).toBe("off");
  });

  it("follows the saved settings", () => {
    const rules = loadRulesFrom({
      daily_capacity_hours: "6",
      load_full_from_pct: 50,
      load_overloaded_above_pct: 120,
    } as never);
    expect(load(3, here, ctx(rules)).status).toBe("full");
    expect(load(7, here, ctx(rules)).status).toBe("full");
    expect(load(8, here, ctx(rules)).status).toBe("overloaded");
  });

  it("lists the running timer first, then in progress", () => {
    const a = task({ task_name: "todo" });
    const b = task({ task_name: "paused", status: "In Progress" });
    const c = task({
      task_name: "running",
      status: "In Progress",
      started_at: new Date(NOW).toISOString(),
    });
    expect(memberDay([a, b, c], here, ctx()).tasks.map((d) => d.task.task_name)).toEqual([
      "running",
      "paused",
      "todo",
    ]);
  });
});

describe("hours logged today", () => {
  const YESTERDAY = "2026-12-15";
  const done = { status: "Completed", completed_at: `${TODAY}T06:00:00Z` } as Partial<Task>;
  const of = (tasks: Task[], user = "u", day = TODAY) =>
    (loggedByDay(tasks, ctx()).get(user)?.get(day) ?? []).map((e) => [e.hours, e.typed, e.running]);

  it("adds up today's timer rows and the running timer, not other days", () => {
    const t = task({
      status: "In Progress",
      system_hours: 5,
      started_at: new Date(NOW - 3_600_000).toISOString(),
      worklogs: [log(TODAY, 2), log(YESTERDAY, 3)],
      start_date: YESTERDAY,
    });
    expect(of([t])).toEqual([[3, false, true]]);
    expect(of([t], "u", YESTERDAY)).toEqual([[3, false, false]]);
  });

  it("uses typed hours when they are more than the timer, here and in the load", () => {
    const t = task({ ...done, actual_hours: 3, system_hours: 0.02, worklogs: [log(TODAY, 0.02)] });
    expect(of([t])).toEqual([[3, true, false]]);
    expect(taskDay(t, ctx()).logged).toBe(3);
  });

  it("lists a task finished without time as 0h, and never counts planned hours as logged", () => {
    expect(of([task({ ...done, planned_hours: 4 })])).toEqual([[0, false, false]]);
  });

  it("gives time to the person who logged it after the task moved to someone else", () => {
    const t = task({ assigned_to: "new", worklogs: [log(TODAY, 2, "old")] });
    expect(of([t], "old")).toEqual([[2, false, false]]);
    expect(of([t], "new")).toEqual([]);
  });

  it("shared rule: hours typed without a timer count on the due date, never after completion", () => {
    const done = { status: "Completed", completed_at: "2026-12-14T06:00:00Z", actual_hours: 20 } as Partial<Task>;
    const days = (due: string) =>
      [...loggedByDay([task({ ...done, due_date: due })], ctx()).get("u")!.entries()].map(([d, [e]]) => [d, e.hours]);
    expect(days("2026-11-05")).toEqual([["2026-11-05", 20]]);
    expect(days("2026-12-31")).toEqual([["2026-12-14", 20]]);
  });

  it("earlier rule: puts hours typed without a timer on the day the task was finished", () => {
    const old = { status: "Completed", start_date: "2026-11-02" } as Partial<Task>;
    const small = task({ ...old, completed_at: "2026-12-14T06:00:00Z", actual_hours: 4 });
    const earlier = (t: Task) => loggedByDay([t], ctx(), false).get("u")!;
    expect(earlier(small).get("2026-12-14")!.map((e) => [e.hours, e.typed, e.running])).toEqual([[4, true, false]]);
    // 20h finished on Monday: Monday, Friday and Thursday, not the weekend.
    const big = task({ ...old, completed_at: "2026-12-14T06:00:00Z", actual_hours: 20 });
    const days = [...earlier(big).entries()].map(([d, [e]]) => [d, e.hours]);
    expect(days).toEqual([
      ["2026-12-14", 6.67],
      ["2026-12-11", 6.67],
      ["2026-12-10", 6.67],
    ]);
  });

  it("ignores a timer left on in a completed task", () => {
    const t = task({
      status: "Completed",
      completed_at: "2026-09-01T06:00:00Z",
      updated_at: "2026-09-01T06:00:00Z",
      start_date: "2026-09-01",
      started_at: "2026-09-01T06:00:00Z",
    });
    expect(of([t])).toEqual([]);
    expect(memberDay([t], here, ctx()).logged).toBe(0);
  });
});

describe("settings and leave rows", () => {
  it("falls back to the built-in rules before the migration has run", () => {
    expect(loadRulesFrom(null)).toEqual(DEFAULT_LOAD_RULES);
    expect(loadRulesFrom({ daily_capacity_hours: 8 })).toEqual(DEFAULT_LOAD_RULES);
    expect(loadRulesFrom({ default_task_hours: 0 }).defaultTaskHours).toBe(0);
  });

  it("reads leave types and ignores requests that do not apply", () => {
    const row = (leave_type: string, status = "approved") => [{ user_id: "u", leave_type, status }];
    expect(leaveToday("u", row("sick"))).toMatchObject({ isOnLeave: true, isHalfDay: false });
    expect(leaveToday("u", row("half_day"))).toMatchObject({ isOnLeave: false, isHalfDay: true });
    expect(leaveToday("u", row("wfh"))).toMatchObject({ isOnLeave: false, isWfh: true });
    expect(leaveToday("u", row("planned", "rejected")).isOnLeave).toBe(false);
    expect(leaveToday("x", row("planned")).isOnLeave).toBe(false);
  });
});
