/**
 * The one rule for whose hours count on which day, used by the Calendar, Member Capacity and
 * Project Hours (switch: USE_SHARED_HOURS_RULE).
 *
 * - A task's hours are max(timer, actual_hours). planned_hours is never counted.
 * - Timer hours count on the days the timer ran, for the person who ran it.
 * - Hours typed beyond the timer go to the assignee on their last timer day; without a timer,
 *   on the due date, else the completion day, else the start day, never after completion (or today).
 * - Open tasks count too. All days are calendar days in IST.
 */
import { formatToDateStr } from "@/lib/task-date-utils";
import { REPORT_TIME_ZONE } from "@/lib/task-reporting-config";

export interface AttributableWorklog {
  user_id?: string | null;
  work_date: string;
  system_hours?: number | string | null;
  logged_hours?: number | string | null;
}

export interface AttributableTask {
  assigned_to?: string | null;
  status?: string | null;
  due_date?: string | null;
  start_date?: string | null;
  completed_at?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
  started_at?: string | null;
  actual_hours?: number | string | null;
  system_hours?: number | string | null;
  worklogs?: readonly AttributableWorklog[] | null;
}

export interface AttributedHours {
  userId: string;
  /** YYYY-MM-DD */
  day: string;
  hours: number;
  /** The part measured by the timer. */
  timer: number;
  /** Its timer is on now (today's entry only). */
  running: boolean;
}

export interface AttributionContext {
  /** YYYY-MM-DD */
  today: string;
  nowMs: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const dayOf = (v?: string | null) => formatToDateStr(v, REPORT_TIME_ZONE);
export const worklogHours = (w: AttributableWorklog) =>
  Math.max(Number(w.system_hours || 0), Number(w.logged_hours || 0));

/** Where hours without a timer belong. */
function fallbackDay(task: AttributableTask, today: string): string {
  const done =
    task.status === "Completed" ? (dayOf(task.completed_at) ?? dayOf(task.updated_at)) : null;
  const day = dayOf(task.due_date) ?? done ?? dayOf(task.start_date) ?? dayOf(task.created_at) ?? today;
  const latest = done ?? today;
  return day > latest ? latest : day;
}

export function attributeHours(task: AttributableTask, ctx: AttributionContext): AttributedHours[] {
  const owner = task.assigned_to ?? null;
  const entries = new Map<string, AttributedHours>();
  const add = (userId: string, day: string, hours: number, timer: number) => {
    const key = `${userId}|${day}`;
    const e = entries.get(key) ?? { userId, day, hours: 0, timer: 0, running: false };
    e.hours += hours;
    e.timer += timer;
    entries.set(key, e);
    return e;
  };

  let logged = 0;
  for (const w of task.worklogs ?? []) {
    const userId = w.user_id || owner;
    const h = worklogHours(w);
    if (!userId || h <= 0) continue;
    logged += h;
    add(userId, w.work_date, h, h);
  }

  const isRunning = !!task.started_at && task.status !== "Completed";
  if (owner && isRunning) {
    const start = Date.parse(task.started_at!);
    const midnight = Date.parse(`${ctx.today}T00:00:00+05:30`);
    if (Number.isFinite(start)) {
      const today = Math.max(0, ctx.nowMs - Math.max(start, midnight)) / 3_600_000;
      const before = Math.max(0, Math.min(midnight, ctx.nowMs) - start) / 3_600_000;
      if (before > 0) add(owner, dayOf(task.started_at) ?? ctx.today, before, before);
      add(owner, ctx.today, today, today).running = true;
    }
  }

  if (owner) {
    // Time banked on the task or typed in that no work log covers.
    const total = Math.max(Number(task.actual_hours || 0), Number(task.system_hours || 0));
    const running = [...entries.values()].reduce((s, e) => s + e.timer, 0) - logged;
    const extra = total - logged - running;
    const ownDays = [...entries.values()].filter((e) => e.userId === owner).map((e) => e.day);
    if (extra > 0.005) add(owner, ownDays.sort().pop() ?? fallbackDay(task, ctx.today), extra, 0);
    // A completed task with no time at all is listed with 0h, so it is not mistaken for no work.
    else if (!ownDays.length && task.status === "Completed") add(owner, fallbackDay(task, ctx.today), 0, 0);
  }

  return [...entries.values()].map((e) => ({ ...e, hours: round2(e.hours), timer: round2(e.timer) }));
}
