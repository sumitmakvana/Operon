/** What a "complete this task" form starts with and accepts. planned_hours is never used. */
export const MISSING_HOURS_MESSAGE = "Please enter logged hours";

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Timer time not yet saved as logged hours (a running session counts up to 8h). */
export function unsavedTimerHours(
  task: { started_at?: string | null; system_hours?: number | string | null; actual_hours?: number | string | null },
  nowMs: number = Date.now(),
): number {
  const running = task.started_at
    ? Math.min(8, Math.max(0, (nowMs - Date.parse(task.started_at)) / 3_600_000))
    : 0;
  return round2(Math.max(0, Number(task.system_hours || 0) + running - Number(task.actual_hours || 0)));
}

export function checkCompletionHours(input: {
  hours: number;
  noHours: boolean;
  alreadyLogged: number;
}): { ok: true; hours: number } | { ok: false; error: string } {
  if (input.noHours) return { ok: true, hours: 0 };
  if (input.hours > 0) return { ok: true, hours: input.hours };
  if (input.alreadyLogged > 0) return { ok: true, hours: 0 };
  return { ok: false, error: MISSING_HOURS_MESSAGE };
}
