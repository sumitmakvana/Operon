/**
 * How busy is someone today? One set of rules for every screen that shows today's load.
 *
 *   load % = today's work / hours available today
 *   today's work = hours already logged today + work left that belongs to today
 *
 * The limits come from Settings > Operations (`work_settings`), edited by managers and admins.
 * Pure functions only: no queries, no React.
 */
import { formatToDateStr, isTaskCompletedToday } from "@/lib/task-date-utils";
import { attributeHours } from "@/lib/hours-attribution";
import { USE_SHARED_HOURS_RULE } from "@/lib/task-reporting-config";
import type { Task, WorkSettings } from "@/lib/types";

export interface LoadRules {
  /** Working hours in a normal day. */
  dailyHours: number;
  /** 1 = Monday … 7 = Sunday. */
  workdays: number[];
  /** Load % from which a day counts as full. */
  fullFromPct: number;
  /** Load % above which a day counts as overloaded. */
  overloadedAbovePct: number;
  /** Hours assumed for a task that has no planned hours. */
  defaultTaskHours: number;
  /** Count late tasks nobody started as today's work. */
  countLateUnstarted: boolean;
}

export const DEFAULT_LOAD_RULES: LoadRules = {
  dailyHours: 8,
  workdays: [1, 2, 3, 4, 5],
  fullFromPct: 80,
  overloadedAbovePct: 100,
  defaultTaskHours: 1,
  countLateUnstarted: false,
};

/** Postgres sends `numeric` as text, and the load columns are missing until their migration has run. */
export function loadRulesFrom(s?: Partial<WorkSettings> | null): LoadRules {
  const d = DEFAULT_LOAD_RULES;
  const num = (v: unknown, fallback: number, min: number) => {
    const n = v === null || v === undefined || v === "" ? NaN : Number(v);
    return Number.isFinite(n) && n >= min ? n : fallback;
  };
  return {
    dailyHours: num(s?.daily_capacity_hours, d.dailyHours, 0.5),
    workdays: Array.isArray(s?.workdays) ? s.workdays.map(Number) : d.workdays,
    fullFromPct: num(s?.load_full_from_pct, d.fullFromPct, 1),
    overloadedAbovePct: num(s?.load_overloaded_above_pct, d.overloadedAbovePct, 1),
    defaultTaskHours: num(s?.default_task_hours, d.defaultTaskHours, 0),
    countLateUnstarted: s?.count_late_unstarted ?? d.countLateUnstarted,
  };
}

export interface LoadContext {
  /** YYYY-MM-DD */
  today: string;
  nowMs: number;
  rules: LoadRules;
  /** Office holidays, YYYY-MM-DD. */
  holidays: ReadonlySet<string>;
}

const DAY_MS = 86_400_000;
const round2 = (n: number) => Math.round(n * 100) / 100;
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);

export function isWorkingDay(date: string, ctx: Pick<LoadContext, "rules" | "holidays">): boolean {
  return (
    ctx.rules.workdays.includes(new Date(utc(date)).getUTCDay() || 7) && !ctx.holidays.has(date)
  );
}

/** Working days from `from` to `to`, both included. Never less than 1, so it is safe to divide by. */
export function workingDaysBetween(
  from: string,
  to: string,
  ctx: Pick<LoadContext, "rules" | "holidays">,
): number {
  let n = 0;
  const end = Math.min(utc(to), utc(from) + 730 * DAY_MS);
  for (let t = utc(from); t <= end; t += DAY_MS) {
    if (isWorkingDay(new Date(t).toISOString().slice(0, 10), ctx)) n++;
  }
  return Math.max(1, n);
}

/**
 * - `today`: counted in today's load
 * - `done`: completed today (its logged hours count)
 * - `late`: past its due date and not started; shown separately
 * - `waiting`: blocked, on hold or in review; nothing for the assignee to do now
 * - `later`: planned for another day
 */
export type TaskDayKind = "today" | "done" | "late" | "waiting" | "later" | "old";

export interface TaskDay {
  task: Task;
  kind: TaskDayKind;
  /** Hours logged today. */
  logged: number;
  /** Hours still to do today. */
  left: number;
  /** No planned hours on the task: `left` uses the default. */
  estimated: boolean;
}

/** Timer hours of the running session: all of it, and the part since midnight. */
function runningHours(task: Task, nowMs: number): { total: number; today: number } {
  if (!task.started_at || task.status === "Completed") return { total: 0, today: 0 };
  const start = Date.parse(task.started_at);
  if (!Number.isFinite(start)) return { total: 0, today: 0 };
  const midnight = new Date(nowMs).setHours(0, 0, 0, 0);
  return {
    total: Math.max(0, nowMs - start) / 3_600_000,
    today: Math.max(0, nowMs - Math.max(start, midnight)) / 3_600_000,
  };
}

type Worklog = NonNullable<Task["worklogs"]>[number];
const worklogHours = (w: Worklog) =>
  Math.max(Number(w.system_hours || 0), Number(w.logged_hours || 0));

export const addDays = (day: string, n: number) =>
  new Date(utc(day) + n * DAY_MS).toISOString().slice(0, 10);

/**
 * Hours the assignee logged on a task, per day: the timer, or the hours typed in when those are more.
 *
 * Typed hours carry no date. With a timer used on one day only, they belong to that day. Without a
 * timer they are shared over the working days the task ran, or, when it stayed open for more than a
 * week, over only as many of its last days as the hours need. On an open task they belong to the day
 * it began.
 */
function assigneeDays(task: Task, ctx: LoadContext): Map<string, { timer: number; hours: number }> {
  const { today } = ctx;
  const entered = Number(task.actual_hours ?? 0);
  const running = runningHours(task, ctx.nowMs);
  const began = formatToDateStr(task.start_date) ?? formatToDateStr(task.created_at) ?? today;
  const start = began > today ? today : began;
  const finished =
    task.status !== "Completed"
      ? null
      : isTaskCompletedToday(task, today)
        ? today
        : (formatToDateStr(task.completed_at) ?? formatToDateStr(task.updated_at));

  const days = new Map<string, { timer: number; hours: number }>();
  const addTimer = (day: string, h: number) => {
    if (h <= 0) return;
    const timer = (days.get(day)?.timer ?? 0) + h;
    days.set(day, { timer, hours: timer });
  };
  addTimer(today, running.today);
  if (running.total > running.today && task.started_at)
    addTimer(formatToDateStr(task.started_at) ?? today, running.total - running.today);
  for (const w of task.worklogs ?? []) {
    if (!w.user_id || w.user_id === task.assigned_to) addTimer(w.work_date, worklogHours(w));
  }
  if (entered <= 0) return days;

  const setTyped = (day: string, h: number) => {
    const timer = days.get(day)?.timer ?? 0;
    days.set(day, { timer, hours: Math.max(timer, h) });
  };
  if (!(task.worklogs ?? []).length && !running.total) {
    if (!finished) {
      setTyped(start, entered);
    } else {
      const spread = [finished];
      const ran = workingDaysBetween(start, finished, ctx);
      const wanted = ran <= 5 ? ran : Math.ceil(entered / ctx.rules.dailyHours);
      for (
        let d = addDays(finished, -1);
        spread.length < wanted && d >= start;
        d = addDays(d, -1)
      ) {
        if (isWorkingDay(d, ctx)) spread.push(d);
      }
      for (const d of spread) setTyped(d, entered / spread.length);
    }
  } else if (days.size === 1 && days.has(start) && (!finished || finished === start)) {
    setTyped(start, entered);
  }
  return days;
}

export interface LogEntry {
  task: Task;
  hours: number;
  /** The part measured by the timer. */
  timer: number;
  /** The hours were typed in by hand. */
  typed: boolean;
  /** Its timer is on now (today's entry only). */
  running: boolean;
}

/**
 * What each person logged: user id, then day, then tasks with the most hours first. Time goes to the
 * person who logged it, also when the task has moved to someone else since. A task completed without
 * any time is listed with 0 hours on that day, so it is not mistaken for no work.
 */
export function loggedByDay(
  tasks: readonly Task[],
  ctx: LoadContext,
  shared: boolean = USE_SHARED_HOURS_RULE,
): Map<string, Map<string, LogEntry[]>> {
  const byUser = new Map<string, Map<string, LogEntry[]>>();
  const add = (userId: string, day: string, e: LogEntry) => {
    let days = byUser.get(userId);
    if (!days) byUser.set(userId, (days = new Map()));
    const list = days.get(day);
    if (list) list.push(e);
    else days.set(day, [e]);
  };
  for (const task of tasks) {
    if (shared) {
      for (const e of attributeHours(task, ctx)) {
        const { userId, day, hours, timer, running } = e;
        add(userId, day, { task, hours, timer, typed: hours > timer, running });
      }
      continue;
    }
    if (task.assigned_to) {
      const days = assigneeDays(task, ctx);
      const running = !!task.started_at && task.status !== "Completed";
      if (running && !days.has(ctx.today)) days.set(ctx.today, { timer: 0, hours: 0 });
      if (task.status === "Completed" && days.size === 0) {
        const day = isTaskCompletedToday(task, ctx.today)
          ? ctx.today
          : (formatToDateStr(task.completed_at) ?? formatToDateStr(task.updated_at));
        if (day) days.set(day, { timer: 0, hours: 0 });
      }
      for (const [day, { timer, hours }] of days) {
        add(task.assigned_to, day, {
          task,
          hours: round2(hours),
          timer: round2(timer),
          typed: hours > timer,
          running: running && day === ctx.today,
        });
      }
    }
    for (const w of task.worklogs ?? []) {
      const h = round2(worklogHours(w));
      if (!w.user_id || w.user_id === task.assigned_to || h <= 0) continue;
      const same = byUser
        .get(w.user_id)
        ?.get(w.work_date)
        ?.find((e) => e.task.id === task.id);
      if (same) same.hours = same.timer = round2(same.hours + h);
      else add(w.user_id, w.work_date, { task, hours: h, timer: h, typed: false, running: false });
    }
  }
  for (const days of byUser.values()) {
    for (const list of days.values()) {
      list.sort((a, b) => Number(b.running) - Number(a.running) || b.hours - a.hours);
    }
  }
  return byUser;
}

export function taskDay(task: Task, ctx: LoadContext): TaskDay {
  const { today, rules } = ctx;
  const planned = Number(task.planned_hours ?? 0);
  const entered = Number(task.actual_hours ?? 0);
  const timerTotal = Number(task.system_hours ?? 0) + runningHours(task, ctx.nowMs).total;
  const start = formatToDateStr(task.start_date) ?? formatToDateStr(task.created_at) ?? today;
  const due = formatToDateStr(task.due_date);
  let logged = assigneeDays(task, ctx).get(today)?.hours ?? 0;

  if (task.status === "Completed") {
    if (!isTaskCompletedToday(task, today))
      return { task, kind: "old", logged: round2(logged), left: 0, estimated: false };
    // Finished without logging any time: assume the planned hours, shared over the days it ran.
    if (!logged && timerTotal === 0) {
      logged = planned / workingDaysBetween(start < today ? start : today, today, ctx);
    }
    return { task, kind: "done", logged: round2(logged), left: 0, estimated: false };
  }

  const estimated = planned <= 0;
  const remaining = Math.max(
    0,
    (estimated ? rules.defaultTaskHours : planned) - Math.max(timerTotal, entered),
  );
  const at = (kind: TaskDayKind, left = 0): TaskDay => ({
    task,
    kind,
    logged: round2(logged),
    left: round2(left),
    estimated,
  });

  if (task.status === "Blocked" || task.status === "On Hold" || task.status === "In Review")
    return at("waiting");

  const started = task.status === "In Progress";
  if (due && due < today)
    return started || rules.countLateUnstarted ? at("today", remaining) : at("late");
  if (!started && start > today) return at("later");
  if (!due)
    return started || formatToDateStr(task.start_date) === today
      ? at("today", remaining)
      : at("later");
  return at("today", remaining / workingDaysBetween(today, due, ctx));
}

export type LoadStatus = "free" | "available" | "full" | "overloaded" | "leave" | "off";

export const LOAD_STATUS_LABEL: Record<LoadStatus, string> = {
  free: "Free",
  available: "Available",
  full: "Full",
  overloaded: "Overloaded",
  leave: "On leave",
  off: "Day off",
};

export interface LeaveLike {
  user_id: string;
  leave_type?: string | null;
  status?: string | null;
}

/** Today's leave of one person. `leaves` are the leave rows that cover today. */
export function leaveToday<L extends LeaveLike>(userId: string, leaves: readonly L[]) {
  const mine = leaves.filter(
    (l) => l.user_id === userId && !["rejected", "cancelled", "tentative"].includes(l.status ?? ""),
  );
  const full = mine.find((l) => l.leave_type !== "wfh" && l.leave_type !== "half_day");
  return {
    leave: full,
    isOnLeave: !!full,
    isHalfDay: !full && mine.some((l) => l.leave_type === "half_day"),
    isWfh: mine.some((l) => l.leave_type === "wfh"),
  };
}

export interface MemberDay {
  /** Hours the person can work today: 0 on leave, holidays and non-working days, half on a half day. */
  capacity: number;
  logged: number;
  left: number;
  /** logged + left */
  hours: number;
  /** Not capped; 0 when there is no capacity. */
  pct: number;
  status: LoadStatus;
  /** Tasks in today's load, running timer first, then in progress. */
  tasks: TaskDay[];
  done: TaskDay[];
  late: TaskDay[];
  waiting: TaskDay[];
}

/** `tasks` are the person's own tasks. */
export function memberDay(
  tasks: readonly Task[],
  leave: { isOnLeave: boolean; isHalfDay: boolean },
  ctx: LoadContext,
): MemberDay {
  const days = tasks.map((t) => taskDay(t, ctx));
  const of = (k: TaskDayKind) => days.filter((d) => d.kind === k);
  const rank = (d: TaskDay) => (d.task.started_at ? 0 : d.task.status === "In Progress" ? 1 : 2);

  const logged = round2(days.reduce((s, d) => s + d.logged, 0));
  const left = round2(days.reduce((s, d) => s + d.left, 0));
  const hours = round2(logged + left);
  const working = isWorkingDay(ctx.today, ctx);
  const capacity =
    leave.isOnLeave || !working ? 0 : ctx.rules.dailyHours * (leave.isHalfDay ? 0.5 : 1);
  // The limits apply to the whole percent people see, so 8h of 8h is full, not overloaded.
  const pct = capacity ? Math.round((hours / capacity) * 100) : 0;

  let status: LoadStatus = "available";
  if (leave.isOnLeave) status = "leave";
  else if (!working) status = "off";
  else if (hours === 0) status = "free";
  else if (pct > ctx.rules.overloadedAbovePct) status = "overloaded";
  else if (pct >= ctx.rules.fullFromPct) status = "full";

  return {
    capacity,
    logged,
    left,
    hours,
    pct,
    status,
    tasks: of("today").sort(
      (a, b) => rank(a) - rank(b) || (a.task.due_date ?? "9").localeCompare(b.task.due_date ?? "9"),
    ),
    done: of("done"),
    late: of("late"),
    waiting: of("waiting"),
  };
}
