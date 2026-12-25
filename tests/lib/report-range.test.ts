import { describe, it, expect } from "vitest";
import { customRangeError, isTaskInReportRange } from "@/lib/report-range";

describe("customRangeError", () => {
  it("accepts a valid range, including a single day", () => {
    expect(customRangeError("2026-11-01", "2026-11-30")).toBeNull();
    expect(customRangeError("2026-11-12", "2026-11-12")).toBeNull();
  });

  it("needs both dates", () => {
    expect(customRangeError("", "")).toBe("Select From Date and To Date.");
    expect(customRangeError("", "2026-11-30")).toBe("Select From Date.");
    expect(customRangeError("2026-11-01", "")).toBe("Select To Date.");
  });

  it("rejects a reversed range and a half-typed year", () => {
    expect(customRangeError("2026-11-30", "2026-10-01")).toMatch(/after/);
    expect(customRangeError("0202-11-01", "2026-11-30")).toMatch(/full year/);
  });
});

describe("isTaskInReportRange", () => {
  const inNov = (t: Parameters<typeof isTaskInReportRange>[0]) =>
    isTaskInReportRange(t, "2026-11-01", "2026-11-30");

  it("places completed tasks by due date, else completion day", () => {
    expect(
      inNov({ status: "Completed", due_date: "2026-11-30", completed_at: "2026-12-02T10:00:00Z" }),
    ).toBe(true);
    expect(
      inNov({ status: "Completed", due_date: "2026-10-31", completed_at: "2026-11-02T10:00:00Z" }),
    ).toBe(false);
    expect(inNov({ status: "Completed", completed_at: "2026-11-02T10:00:00Z" })).toBe(true);
  });

  it("places open tasks by due date, else created day", () => {
    expect(inNov({ status: "In Progress", due_date: "2026-11-05" })).toBe(true);
    expect(inNov({ status: "In Progress", created_at: "2026-11-05T10:00:00Z" })).toBe(true);
    expect(inNov({ status: "In Progress", created_at: "2026-09-05T10:00:00Z" })).toBe(false);
  });
});
