/** One rule, three screens: Calendar, Member Capacity and Project Hours must agree. */
import { describe, expect, it } from "vitest";
import { attributeHours, type AttributableWorklog } from "@/lib/hours-attribution";
import { checkCompletionHours, unsavedTimerHours } from "@/lib/completion-hours";
import { capacitySummary } from "@/lib/capacity-summary";
import { dayHours, monthHours, type DatedLeave } from "@/lib/month-hours";
import { addDays, DEFAULT_LOAD_RULES, loggedByDay, type LoadContext } from "@/lib/workload-rules";
import type { Task } from "@/lib/types";
import { buildMemberRows } from "@/services/capacity-report";
import { leaveHoursBetween, taskHoursBetween, type ReportTask } from "@/services/hours-report";

const FROM = "2026-12-01";
const TO = "2026-12-31";
const ctx: LoadContext = {
  today: "2027-01-02",
  nowMs: Date.parse("2027-01-02T12:00:00+05:30"),
  rules: DEFAULT_LOAD_RULES,
  holidays: new Set(),
};

const log = (work_date: string, system_hours: number, user_id = "me"): AttributableWorklog => ({
  user_id,
  work_date,
  system_hours,
});

let id = 0;
const task = (t: Partial<ReportTask>): ReportTask => ({
  id: `t${++id}`,
  assigned_to: "me",
  status: "Completed",
  project_label: "Alpha",
  created_at: "2026-12-01T05:00:00Z",
  completed_at: "2026-12-17T07:00:00Z",
  actual_hours: 0,
  worklogs: [],
  ...t,
});

const on = (t: ReportTask) => attributeHours(t, ctx).map((e) => [e.day, e.hours]);

describe("attribution", () => {
  it("backdated entry without a timer counts on its due date (T-2589)", () => {
    expect(on(task({ due_date: "2026-11-05", actual_hours: 6 }))).toEqual([["2026-11-05", 6]]);
  });

  it("timer on two days counts both, whatever was saved as actual hours (T-2672, T-2540)", () => {
    const t = task({ actual_hours: 1.9, system_hours: 5.91, worklogs: [log("2026-12-29", 4), log("2026-12-30", 1.91)] });
    expect(on(t)).toEqual([["2026-12-29", 4], ["2026-12-30", 1.91]]);
  });

  it("typed hours beyond the timer go to the last timer day (T-2652)", () => {
    const t = task({ actual_hours: 6, worklogs: [log("2026-12-25", 3.73)], start_date: "2026-12-28" });
    expect(on(t)).toEqual([["2026-12-25", 6]]);
  });

  it("never counts planned hours", () => {
    const t = task({ due_date: "2026-12-10", planned_hours: 8 } as Partial<ReportTask>);
    expect(on(t)).toEqual([["2026-12-10", 0]]);
  });

  it("does not count another person's time twice after a hand-over", () => {
    const t = task({ actual_hours: 5, worklogs: [log("2026-12-03", 3, "before"), log("2026-12-04", 2)] });
    const total = attributeHours(t, ctx).reduce((s, e) => s + e.hours, 0);
    expect(total).toBe(5);
  });

  it("counts an open task", () => {
    const t = task({ status: "In Progress", completed_at: null, due_date: "2027-01-09", actual_hours: 2 });
    expect(attributeHours({ ...t, worklogs: [log("2026-12-30", 2)] }, ctx)[0]).toMatchObject({ day: "2026-12-30", hours: 2 });
  });
});

describe("Calendar, Member Capacity and Project Hours agree", () => {
  const tasks = [
    task({ due_date: "2026-11-05", actual_hours: 6 }),
    task({ due_date: "2026-12-29", actual_hours: 1.9, worklogs: [log("2026-12-29", 4), log("2026-12-30", 1.91)] }),
    task({ due_date: "2026-12-25", actual_hours: 6, worklogs: [log("2026-12-25", 3.73)] }),
    task({ due_date: "2026-12-10", actual_hours: 2.4, project_label: "Unassigned" }),
    task({ due_date: "2026-11-30", worklogs: [log("2026-12-01", 5.3)], project_label: "Beta" }),
    task({ status: "In Progress", completed_at: null, worklogs: [log("2026-12-18", 7)], project_label: "Beta" }),
    task({ due_date: "2026-12-16", planned_hours: 6 } as Partial<ReportTask>),
  ];
  const leaves: DatedLeave[] = [
    { user_id: "me", leave_type: "planned", status: "approved", start_date: "2026-12-21", end_date: "2026-12-21" },
    { user_id: "me", leave_type: "half_day", status: "approved", start_date: "2026-12-22", end_date: "2026-12-22" },
  ];

  const byDay = loggedByDay(tasks as unknown as Task[], ctx).get("me")!;
  const days = [];
  for (let d = FROM; d <= TO; d = addDays(d, 1)) days.push(dayHours(d, byDay.get(d), leaves, ctx));
  const calendar = monthHours(days, ctx);

  const counted = taskHoursBetween(tasks, new Set(["me"]), FROM, TO, ctx);
  const projects: Record<string, number> = {};
  for (const r of counted) if (r.hours > 0) projects[r.projectName] = (projects[r.projectName] ?? 0) + r.hours;
  const leaveHours = leaveHoursBetween(leaves, FROM, TO, ctx);
  const rows = buildMemberRows("Me", { ...projects, Leave: leaveHours }, {}, 23 * 8);
  const capacity = rows.find((r) => r.isTotalRow)!;
  const projectHours = Math.round(Object.values(projects).reduce((s, h) => s + h, 0) * 10) / 10;

  it("the same logged hours on all three, Unassigned included", () => {
    expect(calendar.logged).toBe(26.6);
    expect(capacity.hours).toBe(calendar.logged);
    expect(projectHours).toBe(calendar.logged);
    expect(projects.Unassigned).toBe(2.4);
  });

  it("the same Expected: approved leave is taken off", () => {
    expect(leaveHours).toBe(12);
    expect(calendar.expected).toBe(172);
    const meta = {
      monthLabel: "December 2026",
      totalWorkingDays: 23,
      workingDaysTillToday: 23,
      dailyCapacityHours: 8,
      totalWorkingHours: 184,
      totalMembers: 1,
      leaveHoursTillToday: leaveHours,
    };
    expect(capacitySummary(meta).expected).toBe(calendar.expected);
    expect(capacity.availableCapacity).toBe(calendar.expected);
  });

  it("only the asked members are counted", () => {
    expect(taskHoursBetween(tasks, new Set(["someone-else"]), FROM, TO, ctx)).toEqual([]);
  });
});

describe("completing a task", () => {
  it("asks for hours unless they are already logged or 'No hours logged' is ticked", () => {
    expect(checkCompletionHours({ hours: 0, noHours: false, alreadyLogged: 0 })).toEqual({ ok: false, error: "Please enter logged hours" });
    expect(checkCompletionHours({ hours: 0, noHours: true, alreadyLogged: 0 })).toEqual({ ok: true, hours: 0 });
    expect(checkCompletionHours({ hours: 2, noHours: false, alreadyLogged: 0 })).toEqual({ ok: true, hours: 2 });
    expect(checkCompletionHours({ hours: 0, noHours: false, alreadyLogged: 3 })).toEqual({ ok: true, hours: 0 });
  });

  it("prefills only timer time that is not saved yet", () => {
    expect(unsavedTimerHours({ system_hours: 5.91, actual_hours: 1.9 })).toBe(4.01);
    expect(unsavedTimerHours({ system_hours: 0, actual_hours: 0 })).toBe(0);
  });
});
