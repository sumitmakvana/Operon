/** Team totals of the monthly capacity report: the same figures on the page and in its exports. */
export interface CapacityReportMeta {
  monthLabel: string;
  totalWorkingDays: number;
  workingDaysTillToday: number;
  dailyCapacityHours: number;
  totalWorkingHours: number;
  totalMembers: number;
  /** Approved leave hours of these members up to today; taken off Expected. */
  leaveHoursTillToday?: number;
}

export interface CapacitySummary {
  workingDays: number;
  perMember: number;
  members: number;
  gross: number;
  daysTillToday: number;
  /** Working days so far x daily hours x members in the active filters, less approved leave. */
  expected: number;
  logged: number;
  /** expected - logged; negative when the team is ahead. */
  remaining: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function capacitySummary(
  meta: CapacityReportMeta,
  projectSummary: ReadonlyArray<{ isTotalRow?: boolean; teamHours: number }> = [],
): CapacitySummary {
  const expected = round1(
    meta.workingDaysTillToday * meta.dailyCapacityHours * meta.totalMembers - (meta.leaveHoursTillToday ?? 0),
  );
  const logged = round1(projectSummary.find((r) => r.isTotalRow)?.teamHours ?? 0);
  return {
    workingDays: meta.totalWorkingDays,
    perMember: round1(meta.totalWorkingHours),
    members: meta.totalMembers,
    gross: round1(meta.totalMembers * meta.totalWorkingHours),
    daysTillToday: meta.workingDaysTillToday,
    expected,
    logged,
    remaining: round1(expected - logged),
  };
}

/** Label and value rows for the top of a CSV or Excel sheet. */
export function capacitySummaryRows(s: CapacitySummary): (string | number)[][] {
  return [
    ["Working Days", s.workingDays],
    ["Per Member (hours)", s.perMember],
    ["Members", s.members],
    ["Team Gross Capacity (hours)", s.gross],
    ["Working Days Till Today", s.daysTillToday],
    ["Expected Till Today (hours)", s.expected],
    ["Logged Till Today (hours)", s.logged],
    s.remaining < 0
      ? ["Ahead (hours)", Math.abs(s.remaining)]
      : ["Remaining Till Today (hours)", s.remaining],
  ];
}
