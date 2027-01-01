import type { AppNotification } from "@/lib/types";

export type NotificationSeverity = "urgent" | "attention" | "info" | "muted";

// By type only: titles such as the EOD digest's "0 blocked" must not raise the severity.
const SEVERITY_BY_TYPE: Record<string, NotificationSeverity> = {
  task_blocked: "urgent",
  review_changes_requested: "attention",
  review_requested: "attention",
  approval_request: "attention",
  timer_auto_paused: "attention",
  task_assigned: "info",
  mention: "info",
  note_shared: "info",
  leave_applied: "info",
  wfh_applied: "info",
  leave_status_updated: "info",
  wfh_status_updated: "info",
  leave_cancelled: "info",
  wfh_cancelled: "info",
  leave_advance_alert: "info",
  wfh_advance_alert: "info",
};

/** Types not listed (digests, approvals already given) are muted. */
export function notificationSeverity(type: string): NotificationSeverity {
  return SEVERITY_BY_TYPE[type] ?? "muted";
}

/** Pinned while unread; once read it returns to its place by date. */
export function isPinned(n: AppNotification): boolean {
  const severity = notificationSeverity(n.type);
  return !n.read_at && (severity === "urgent" || severity === "attention");
}

const newestFirst = (a: AppNotification, b: AppNotification) =>
  Date.parse(b.created_at) - Date.parse(a.created_at);

/** Pinned rows (urgent before attention) apart from the rest, each newest first. */
export function splitByPriority(items: AppNotification[]) {
  const rank = (n: AppNotification) => (notificationSeverity(n.type) === "urgent" ? 0 : 1);
  return {
    pinned: items.filter(isPinned).sort((a, b) => rank(a) - rank(b) || newestFirst(a, b)),
    rest: items.filter((n) => !isPinned(n)).sort(newestFirst),
  };
}
