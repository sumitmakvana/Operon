import { describe, expect, it } from "vitest";
import { dayHours, monthHours, type DatedLeave } from "@/lib/month-hours";
import { addDays, DEFAULT_LOAD_RULES, type LoadContext, type LogEntry } from "@/lib/workload-rules";

// Wednesday. December 2026 has 23 weekdays; 1–15 December has 11.
const TODAY = "2026-12-16";
const ctx = (o: Partial<LoadContext> = {}): LoadContext => ({
  today: TODAY,
  nowMs: 0,
  rules: DEFAULT_LOAD_RULES,
  holidays: new Set(),
  ...o,
});
const entry = (hours: number) => [{ hours } as LogEntry];
const leave = (start_date: string, end_date: string, o: Partial<DatedLeave> = {}): DatedLeave => ({
  user_id: "u",
  leave_type: "planned",
  status: "approved",
  start_date,
  end_date,
  ...o,
});
const december = (log: (d: string) => number, leaves: DatedLeave[] = [], c = ctx()) =>
  monthHours(
    Array.from({ length: 31 }, (_, i) => addDays("2026-12-01", i)).map((d) =>
      dayHours(d, log(d) ? entry(log(d)) : [], leaves, c),
    ),
    c,
  );

describe("one day", () => {
  it("shows what is left of a working day, and nothing left once it is full", () => {
    expect(dayHours("2026-12-15", entry(4), [], ctx())).toMatchObject({ target: 8, logged: 4, left: 4 });
    expect(dayHours("2026-12-15", entry(9), [], ctx()).left).toBe(0);
    expect(dayHours("2026-12-15", [], [], ctx()).left).toBe(8);
  });
  it("logged + left adds up to the target as shown", () => {
    expect(dayHours("2026-12-15", entry(3.25), [], ctx()).left).toBe(4.7); // 3.3 + 4.7
  });
  it("counts hours over the target as extra, and all of them on a day off", () => {
    expect(dayHours("2026-12-15", entry(8.6), [], ctx())).toMatchObject({ left: 0, extra: 0.6 });
    expect(dayHours("2026-12-15", entry(8.02), [], ctx()).extra).toBe(0); // shown as 8h
    expect(dayHours("2026-12-15", entry(4), [], ctx()).extra).toBe(0);
    expect(dayHours("2026-12-12", entry(2.8), [], ctx()).extra).toBe(2.8);
  });
  it("has nothing left on a day to come", () => {
    expect(dayHours("2026-12-17", [], [], ctx())).toMatchObject({ target: 8, left: 0 });
  });
  it("expects nothing on weekends, holidays and leave, half on a half day", () => {
    const c = ctx({ holidays: new Set(["2026-12-14"]) });
    expect(dayHours("2026-12-12", entry(2), [], c)).toMatchObject({ kind: "off", target: 0, logged: 2, left: 0 });
    expect(dayHours("2026-12-14", [], [], c)).toMatchObject({ kind: "holiday", left: 0 });
    expect(dayHours("2026-12-15", [], [leave("2026-12-15T00:00:00", "2026-12-15")], c)).toMatchObject({ kind: "leave", left: 0 });
    expect(dayHours("2026-12-15", entry(1), [leave("2026-12-15", "2026-12-15", { leave_type: "half_day" })], c)).toMatchObject({
      isHalfDay: true,
      target: 4,
      left: 3,
    });
  });
  it("WFH and rejected or tentative leave are normal working days", () => {
    for (const o of [{ leave_type: "wfh" }, { status: "rejected" }, { status: "tentative" }])
      expect(dayHours("2026-12-15", [], [leave("2026-12-15", "2026-12-15", o)], ctx()).target).toBe(8);
  });
  it("uses the daily hours from Settings", () => {
    expect(dayHours("2026-12-15", [], [], ctx({ rules: { ...DEFAULT_LOAD_RULES, dailyHours: 7.5 } })).left).toBe(7.5);
  });
});

describe("the month", () => {
  const weekdays = (until: string, h: number) => (d: string) =>
    d < until && ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()) ? h : 0;

  it("takes leave and holidays out of the expected hours", () => {
    const m = december(
      () => 0,
      [leave("2026-12-03", "2026-12-07"), leave("2026-12-09", "2026-12-09", { leave_type: "half_day" })],
      // The 25th is a Friday, the 26th a Saturday.
      ctx({ holidays: new Set(["2026-12-25", "2026-12-26"]) }),
    );
    expect(m).toMatchObject({ workingDays: 18.5, leaveDays: 3.5, holidays: 1, expected: 148, logged: 0, remaining: 148 });
  });
  it("is on track when the days before today are covered; today itself is not held against anyone", () => {
    expect(december(weekdays(TODAY, 8))).toMatchObject({
      expected: 184,
      logged: 88,
      remaining: 96,
      extra: 0,
      pct: 48,
      status: { label: "On track", tone: "good" },
    });
  });
  it("says how far behind, as a warning below the full-day limit", () => {
    expect(december(weekdays(TODAY, 7.5)).status).toEqual({ label: "5.5h behind", tone: "muted" });
    expect(december(weekdays(TODAY, 4)).status).toEqual({ label: "44h behind", tone: "warn" });
  });
  it("has its own words for past and coming months", () => {
    const after = ctx({ today: "2027-01-04" });
    expect(december(weekdays("2027", 8), [], after).status.label).toBe("Target met");
    expect(december(weekdays("2027", 7), [], after).status.label).toBe("23h short");
    expect(december(() => 0, [], ctx({ today: "2026-11-30" })).status.label).toBe("Not started");
  });
  it("never shows negative remaining hours", () => {
    expect(december(weekdays("2027", 10))).toMatchObject({ logged: 230, remaining: 0, extra: 46, pct: 125 });
  });
});
