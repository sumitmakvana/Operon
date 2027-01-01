/**
 * One person's hours on the Calendar: each day against its target, and the month's totals.
 * Pure functions only. Logged hours come from `loggedByDay`, so they match Team Capacity > Logged hours.
 */
import {
  isWorkingDay,
  leaveToday,
  type LeaveLike,
  type LoadContext,
  type LogEntry,
} from "@/lib/workload-rules";

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Short hours for tight places: 8h, 3.5h. */
export const shortHours = (n: number) => `${round1(n)}h`;

export type DatedLeave = LeaveLike & { start_date: string; end_date: string };

export interface DayHours {
  /** YYYY-MM-DD */
  day: string;
  kind: "work" | "leave" | "holiday" | "off";
  /** Half-day leave: half the target. */
  isHalfDay: boolean;
  /** Hours expected: 0 on leave, holidays and non-working days. */
  target: number;
  logged: number;
  /** Hours short of the target. Always 0 on days still to come. */
  left: number;
  /** Hours over the target; on a day off, everything logged. */
  extra: number;
  entries: LogEntry[];
}

/** `leaves` are the person's own leave rows, of any date. */
export function dayHours(
  day: string,
  entries: LogEntry[] = [],
  leaves: readonly DatedLeave[],
  ctx: LoadContext,
): DayHours {
  const covering = leaves.filter(
    (l) => l.start_date.slice(0, 10) <= day && day <= l.end_date.slice(0, 10),
  );
  const leave = covering.length
    ? leaveToday(covering[0].user_id, covering)
    : { isOnLeave: false, isHalfDay: false };
  const kind = ctx.holidays.has(day)
    ? "holiday"
    : !isWorkingDay(day, ctx)
      ? "off"
      : leave.isOnLeave
        ? "leave"
        : "work";
  const isHalfDay = kind === "work" && leave.isHalfDay;
  const target = kind === "work" ? ctx.rules.dailyHours * (isHalfDay ? 0.5 : 1) : 0;
  const logged = entries.reduce((s, e) => s + e.hours, 0);
  // From the rounded hours people see, so that logged + left always adds up to the target.
  const left = day > ctx.today ? 0 : Math.max(0, round1(target - round1(logged)));
  const extra = Math.max(0, round1(round1(logged) - target));
  return { day, kind, isHalfDay, target, logged, left, extra, entries };
}

export interface MonthHours {
  /** Days the person is expected to work; a half day counts as 0.5. */
  workingDays: number;
  leaveDays: number;
  /** Office holidays that fall on a working weekday. */
  holidays: number;
  expected: number;
  logged: number;
  remaining: number;
  /** Logged beyond the month's expected hours. Short days are made up first, so this is not the sum of the days' extra. */
  extra: number;
  /** Logged as a whole percent of expected, not capped. */
  pct: number;
  status: { label: string; tone: "good" | "warn" | "muted" };
}

/** `days` are all the days of one month. */
export function monthHours(days: readonly DayHours[], ctx: LoadContext): MonthHours {
  const { today, rules } = ctx;
  const sum = (list: readonly DayHours[], of: (d: DayHours) => number) =>
    list.reduce((s, d) => s + of(d), 0);
  const expected = round1(sum(days, (d) => d.target));
  const logged = round1(sum(days, (d) => d.logged));
  const weekday = (d: DayHours) => isWorkingDay(d.day, { rules, holidays: new Set() });

  // Today is still going on, so only the days before it can put someone behind.
  const due = round1(sum(days.filter((d) => d.day < today), (d) => d.target));
  const short = round1(due - logged);
  const past = days.length > 0 && days[days.length - 1].day < today;
  const upcoming = days.length > 0 && days[0].day > today;

  let status: MonthHours["status"];
  if (upcoming) status = { label: "Not started", tone: "muted" };
  else if (expected === 0) status = { label: "No working days", tone: "muted" };
  else if (short <= 0) status = { label: past ? "Target met" : "On track", tone: "good" };
  else
    status = {
      label: `${shortHours(short)} ${past ? "short" : "behind"}`,
      tone: (logged / due) * 100 >= rules.fullFromPct ? "muted" : "warn",
    };

  return {
    workingDays: sum(days, (d) => (d.kind === "work" ? (d.isHalfDay ? 0.5 : 1) : 0)),
    leaveDays: sum(days, (d) => (d.kind === "leave" ? 1 : d.isHalfDay ? 0.5 : 0)),
    holidays: days.filter((d) => d.kind === "holiday" && weekday(d)).length,
    expected,
    logged,
    remaining: Math.max(0, round1(expected - logged)),
    extra: Math.max(0, round1(logged - expected)),
    pct: expected ? Math.round((logged / expected) * 100) : 0,
    status,
  };
}
