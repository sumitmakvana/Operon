/** Date-range rules for the Reports page (Exports & Reports). */
import { formatToDateStr } from "@/lib/task-date-utils";
import {
  REPORT_TIME_ZONE,
  reportBucketDate,
  type ReportTaskLike,
} from "@/lib/task-reporting-config";

export const MIN_REPORT_DATE = "2000-01-01";
export const MAX_REPORT_DATE = "2100-12-31";

/** Why a custom From / To pair cannot be reported on, or null when it is valid (YYYY-MM-DD). */
export function customRangeError(from: string, to: string): string | null {
  if (!from && !to) return "Select From Date and To Date.";
  if (!from) return "Select From Date.";
  if (!to) return "Select To Date.";
  // A date input reports partial years (0002, 0020, 0202) while the year is being typed.
  if ([from, to].some((d) => d < MIN_REPORT_DATE || d > MAX_REPORT_DATE)) {
    return "Enter a full year between 2000 and 2100.";
  }
  if (from > to) return "From Date cannot be after To Date.";
  return null;
}

/**
 * Whether a task belongs to the report period. Completed tasks use the same day as the report
 * (due date, else completion day); open tasks use due date, else the day they were created.
 */
export function isTaskInReportRange(t: ReportTaskLike, from: string, to: string): boolean {
  const day =
    t.status === "Completed"
      ? reportBucketDate(t)
      : formatToDateStr(t.due_date || t.created_at || "", REPORT_TIME_ZONE);
  return Boolean(day) && day! >= from && day! <= to;
}
