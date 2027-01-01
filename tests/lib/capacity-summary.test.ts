import { beforeEach, describe, expect, it, vi } from "vitest";
import { capacitySummary, capacitySummaryRows } from "@/lib/capacity-summary";
import { downloadCSV } from "@/lib/csv";
import { exportCapacityReportToCSV } from "@/services/exports";

vi.mock("@/lib/csv", () => ({ toCSV: vi.fn(), downloadCSV: vi.fn() }));

// The figures of the December 2026 report.
const meta = {
  monthLabel: "December 2026",
  totalWorkingDays: 23,
  workingDaysTillToday: 23,
  dailyCapacityHours: 8,
  totalWorkingHours: 184,
  totalMembers: 11,
};
const total = (teamHours: number) => [{ teamHours: 5 }, { teamHours, isTotalRow: true }];

describe("capacity summary", () => {
  beforeEach(() => vi.clearAllMocks());

  it("adds up the team totals", () => {
    expect(capacitySummary(meta, total(1003.3))).toMatchObject({
      gross: 2024,
      expected: 2024,
      logged: 1003.3,
      remaining: 1020.7,
    });
  });

  it("says Ahead when more is logged than expected", () => {
    const s = capacitySummary({ ...meta, workingDaysTillToday: 1 }, total(100));
    expect(s.remaining).toBe(-12);
    expect(capacitySummaryRows(s).at(-1)).toEqual(["Ahead (hours)", 12]);
  });

  it("puts the totals above the member table in the CSV", () => {
    const row = {
      teamMember: "Asha",
      projectName: "Web",
      hours: 8,
      autoHours: 0,
      totalWorkingHours: 184,
      pctProject: "4%",
    };
    const summary = capacitySummary(meta, total(1003.3));
    exportCapacityReportToCSV("December 2026", [row] as never, "f.csv", summary);
    const lines = (vi.mocked(downloadCSV).mock.calls[0][1] as unknown as string).split("\n");
    const at = (s: string) => lines.findIndex((l) => l.startsWith(s));
    expect(lines[0]).toMatch(/^Member Capacity Breakdown - December 2026/);
    expect(lines[at("Team Gross Capacity")]).toMatch(/,2024(,|$)/);
    expect(lines[at("Remaining Till Today")]).toMatch(/,1020\.7(,|$)/);
    expect(at("Team Member")).toBeGreaterThan(at("Remaining Till Today"));
    expect(lines[at("Asha")]).toBe("Asha,,Web,8,0,184,4%");
  });
});
