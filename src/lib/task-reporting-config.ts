/**
 * Single switch for how completed-task hours are bucketed and counted, shared by the
 * Month Report (src/services/exports.functions.ts) and the Team Capacity History modal
 * (src/routes/_authenticated/team-capacity.tsx).
 *
 * true  (new)    - tasks are grouped by due date (falling back to completion date, IST), hours are
 *                  `actual_hours || planned_hours || 0`, and tasks finished after their due date are
 *                  flagged "Completed late".
 * false (legacy) - Month Report counts only logged hours (EOD submissions / tasks.actual_hours)
 *                  grouped by completion date; History modal groups by completion date.
 *
 * Revert by flipping this to `false`. Nothing else needs to change.
 */
import { formatToDateStr } from "@/lib/task-date-utils";

export const USE_DUE_DATE_AND_PLANNED_FALLBACK = true;

/**
 * Calendar, Member Capacity and Project Hours share src/lib/hours-attribution.ts, and completing a
 * task never copies planned hours. false restores the earlier behaviour of all of these.
 */
export const USE_SHARED_HOURS_RULE: boolean = true;

/** "Pending / Unlogged" looks at tasks from this day on; older ones are left alone. */
export const UNLOGGED_SINCE = "2026-12-01";

/** All report/history dates are calendar days in this zone. */
export const REPORT_TIME_ZONE = "Asia/Kolkata";

export interface ReportTaskLike {
  status?: string | null;
  due_date?: string | null;
  completed_at?: string | null;
  updated_at?: string | null;
  actual_hours?: number | string | null;
  planned_hours?: number | string | null;
  created_at?: string | null;
}

/** IST calendar day the task was completed on (`completed_at`, else `updated_at` for legacy rows). */
export function completionDateStr(t: ReportTaskLike): string | null {
  return (
    (t.completed_at ? formatToDateStr(t.completed_at, REPORT_TIME_ZONE) : null) ||
    (t.updated_at ? formatToDateStr(t.updated_at, REPORT_TIME_ZONE) : null)
  );
}

/**
 * Timestamp to store as `completed_at` when a user picks the day work was actually completed
 * (backlog entry). 18:00 IST keeps the IST calendar day stable whether it is later read as UTC or IST.
 */
export function completedAtFromDateStr(dateStr: string): string {
  return new Date(`${dateStr}T18:00:00+05:30`).toISOString();
}

/**
 * The day a completed task is grouped under.
 * New mode: due_date, else the completion day. (`tasks` has no planned_date column.)
 * Legacy:   the completion day.
 */
export function reportBucketDate(t: ReportTaskLike): string | null {
  if (!USE_DUE_DATE_AND_PLANNED_FALLBACK) return completionDateStr(t);
  return (t.due_date ? formatToDateStr(t.due_date, REPORT_TIME_ZONE) : null) || completionDateStr(t);
}

/** Hours counted for a completed task: logged hours, else planned hours. */
export function reportHours(t: ReportTaskLike): number {
  return Number(t.actual_hours || t.planned_hours || 0);
}

/**
 * Late-completion info (new mode only). Compares the IST completion day with the due day, so a task
 * finished on its due date is on time. Returns null when not late, when there is no due date or
 * `completed_at`, or when the flag is off.
 */
export function lateCompletion(t: ReportTaskLike): { daysLate: number } | null {
  if (!USE_DUE_DATE_AND_PLANNED_FALLBACK) return null;
  if (!t.due_date || !t.completed_at) return null;
  const due = formatToDateStr(t.due_date, REPORT_TIME_ZONE);
  const done = formatToDateStr(t.completed_at, REPORT_TIME_ZONE);
  if (!due || !done || done <= due) return null;
  const daysLate = Math.round((Date.parse(done) - Date.parse(due)) / 86_400_000);
  return daysLate > 0 ? { daysLate } : null;
}

export interface CompletionLabels {
  /** Completed after its due date. */
  late: { daysLate: number; label: string; title: string } | null;
  /** Logged (created) on a later day than it was completed, i.e. a backlog entry. */
  backlog: { loggedOn: string; label: string; title: string } | null;
}

function shortDay(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/**
 * Single source of truth for the "Late" and "Backlog / Logged on" labels shown wherever completed
 * tasks are listed or reported. Only completed tasks get labels. Render with <CompletionBadges />.
 */
export function completionLabels(t: ReportTaskLike): CompletionLabels {
  if (t.status !== "Completed") return { late: null, backlog: null };

  const lateInfo = lateCompletion(t);
  const done = completionDateStr(t);
  const created = t.created_at ? formatToDateStr(t.created_at, REPORT_TIME_ZONE) : null;

  return {
    late: lateInfo
      ? {
          daysLate: lateInfo.daysLate,
          label: `Late ${lateInfo.daysLate}d`,
          title: `Completed ${done}, due ${t.due_date ? formatToDateStr(t.due_date, REPORT_TIME_ZONE) : "-"}`,
        }
      : null,
    backlog:
      done && created && created > done
        ? {
            loggedOn: created,
            label: `Backlog · Logged on ${shortDay(created)}`,
            title: `Completed ${done}, but logged on ${created}`,
          }
        : null,
  };
}
