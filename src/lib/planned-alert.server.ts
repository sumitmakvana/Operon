/**
 * Planned-hours alert + 5-minute auto-pause (server side).
 *
 * Lifecycle of one running session:
 *   1. worked time (system_hours + time since started_at) reaches planned_hours
 *      -> claimPlannedAlert() stamps planned_alert_at (the moment the plan was reached) and
 *         auto_pause_at (= max(that moment, now) + 5 min). One atomic UPDATE, so several tabs,
 *         devices and the sweeper can race and exactly one wins.
 *   2. the user answers (Mark Done / Pause Now / a normal pause) -> the regular update paths run and
 *      the trg_tasks_planned_alert_reset trigger clears both columns.
 *   3. no answer by auto_pause_at -> autoPauseDueTimers() stops the timer and banks time only up to
 *      planned_alert_at, so the idle wait is not counted. Worklog gets ended_by = 'auto-pause'.
 *
 * The alert only fires when the plan is crossed *during* the running session
 * (banked system_hours < planned_hours), so resuming a task that is already over plan never re-alerts.
 */
import type { PoolClient } from "pg";
import { getPool } from "@/integrations/postgres/client.server";
import { bankTimer, MAX_SESSION_HOURS } from "@/lib/task-timer.server";

export const AUTO_PAUSE_MINUTES = 5;
const SWEEP_MS = 15_000;

export type ClaimResult =
  | { state: "claimed" | "pending"; planned_alert_at: string; auto_pause_at: string }
  | { state: "not_due"; dueInMs: number }
  | { state: "not_applicable" };

/** SQL fragment: the instant worked time reaches the plan, for a running task row aliased `t`. */
const THRESHOLD_SQL = `(t.started_at + make_interval(secs => ((t.planned_hours - COALESCE(t.system_hours, 0)) * 3600)::double precision))`;

/** Conditions under which a running task may raise the planned-hours alert. */
const ELIGIBLE_SQL = `
  t.started_at IS NOT NULL
  AND t.status = 'In Progress'
  AND t.planned_hours IS NOT NULL AND t.planned_hours > 0
  AND COALESCE(t.system_hours, 0) < t.planned_hours
  AND (t.planned_hours - COALESCE(t.system_hours, 0)) <= ${MAX_SESSION_HOURS}
`;

/**
 * Raise the alert for one task if it is due. `userId` (when given) must be the assignee.
 * Safe to call repeatedly / concurrently.
 */
export async function claimPlannedAlert(
  client: Pick<PoolClient, "query">,
  taskId: string,
  userId?: string,
): Promise<ClaimResult> {
  const claimed = await client.query<{ planned_alert_at: string; auto_pause_at: string }>(
    `UPDATE public.tasks t
        SET planned_alert_at = ${THRESHOLD_SQL},
            auto_pause_at = GREATEST(${THRESHOLD_SQL}, NOW()) + make_interval(mins => $3)
      WHERE t.id = $1
        AND ($2::uuid IS NULL OR t.assigned_to = $2::uuid)
        AND t.planned_alert_at IS NULL
        AND ${ELIGIBLE_SQL}
        AND ${THRESHOLD_SQL} <= NOW()
      RETURNING t.planned_alert_at::text AS planned_alert_at, t.auto_pause_at::text AS auto_pause_at`,
    [taskId, userId ?? null, AUTO_PAUSE_MINUTES],
  );
  if (claimed.rows[0]) return { state: "claimed", ...claimed.rows[0] };

  const cur = await client.query<{
    eligible: boolean;
    planned_alert_at: string | null;
    auto_pause_at: string | null;
    due_in_ms: number | null;
  }>(
    `SELECT (${ELIGIBLE_SQL}) AS eligible,
            t.planned_alert_at::text AS planned_alert_at,
            t.auto_pause_at::text AS auto_pause_at,
            (EXTRACT(EPOCH FROM (${THRESHOLD_SQL} - NOW())) * 1000)::float8 AS due_in_ms
       FROM public.tasks t
      WHERE t.id = $1 AND ($2::uuid IS NULL OR t.assigned_to = $2::uuid)`,
    [taskId, userId ?? null],
  );
  const row = cur.rows[0];
  if (!row) return { state: "not_applicable" };
  if (row.planned_alert_at && row.auto_pause_at) {
    return {
      state: "pending",
      planned_alert_at: row.planned_alert_at,
      auto_pause_at: row.auto_pause_at,
    };
  }
  if (row.eligible && row.due_in_ms !== null && row.due_in_ms > 0) {
    return { state: "not_due", dueInMs: Math.ceil(row.due_in_ms) };
  }
  return { state: "not_applicable" };
}

/** Claim every task whose plan was just reached (covers users with no open tab). */
export async function claimDuePlannedAlerts(): Promise<number> {
  const res = await getPool().query(
    `UPDATE public.tasks t
        SET planned_alert_at = ${THRESHOLD_SQL},
            auto_pause_at = GREATEST(${THRESHOLD_SQL}, NOW()) + make_interval(mins => $1)
      WHERE t.planned_alert_at IS NULL
        AND ${ELIGIBLE_SQL}
        AND ${THRESHOLD_SQL} <= NOW()`,
    [AUTO_PAUSE_MINUTES],
  );
  return res.rowCount ?? 0;
}

/**
 * Pause every timer whose alert went unanswered. Banks time only up to planned_alert_at.
 * Each task is handled in its own transaction under a row lock and re-checked, so a user who
 * pauses / completes at the same moment is never double-banked.
 */
export async function autoPauseDueTimers(): Promise<string[]> {
  const pool = getPool();
  const due = await pool.query<{ id: string }>(
    `SELECT id FROM public.tasks
      WHERE started_at IS NOT NULL AND planned_alert_at IS NOT NULL AND auto_pause_at <= NOW()`,
  );
  const paused: string[] = [];
  for (const { id } of due.rows) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const r = await client.query<{
        assigned_to: string | null;
        status: string;
        started_at: string;
        system_hours: number | null;
        planned_alert_at: string;
        task_code: string | null;
        task_name: string | null;
      }>(
        `SELECT assigned_to, status::text AS status, started_at::text AS started_at, system_hours,
                planned_alert_at::text AS planned_alert_at, task_code, task_name
           FROM public.tasks
          WHERE id = $1 AND started_at IS NOT NULL AND planned_alert_at IS NOT NULL AND auto_pause_at <= NOW()
          FOR UPDATE`,
        [id],
      );
      const t = r.rows[0];
      if (!t || !t.assigned_to) {
        await client.query("ROLLBACK");
        continue;
      }
      const elapsed = await bankTimer(client as PoolClient, {
        taskId: id,
        userId: t.assigned_to,
        startedAt: t.started_at,
        endAt: t.planned_alert_at,
        endedBy: "auto-pause",
      });
      await client.query(
        `UPDATE public.tasks
            SET started_at = NULL, system_hours = $1,
                version = version + 1, updated_at = NOW(), updated_by = $2
          WHERE id = $3`,
        [Number(t.system_hours ?? 0) + elapsed, t.assigned_to, id],
      );
      await client.query("SAVEPOINT history_auto_pause");
      try {
        await client.query(
          `INSERT INTO public.task_history (task_id, old_status, new_status, updated_by, comment)
           VALUES ($1, $2, $2, $3, $4)`,
          [
            id,
            t.status,
            t.assigned_to,
            `Timer auto-paused — planned hours reached, no response in ${AUTO_PAUSE_MINUTES} minutes`,
          ],
        );
        await client.query("RELEASE SAVEPOINT history_auto_pause");
      } catch (e) {
        await client.query("ROLLBACK TO SAVEPOINT history_auto_pause");
        console.warn("[planned-alert] history insert failed:", (e as Error).message);
      }
      await client.query("SAVEPOINT notif_auto_pause");
      try {
        const label = t.task_code
          ? `[${t.task_code}] ${t.task_name ?? ""}`
          : (t.task_name ?? "Task");
        await client.query(
          `INSERT INTO public.notifications (user_id, type, title, body, task_id)
           VALUES ($1, 'timer_auto_paused', 'Timer auto-paused', $2, $3)`,
          [
            t.assigned_to,
            `${label.trim()} — planned hours reached and there was no response, so the timer was paused. Resume it from the task when you are back.`,
            id,
          ],
        );
        await client.query("RELEASE SAVEPOINT notif_auto_pause");
      } catch (e) {
        await client.query("ROLLBACK TO SAVEPOINT notif_auto_pause");
        console.warn("[planned-alert] notification insert failed:", (e as Error).message);
      }
      await client.query("COMMIT");
      paused.push(id);
    } catch (e) {
      try {
        await client.query("ROLLBACK");
      } catch {
        /* connection already broken */
      }
      console.warn("[planned-alert] auto-pause failed:", id, (e as Error).message);
    } finally {
      client.release();
    }
  }
  return paused;
}

const g = globalThis as unknown as {
  __plannedAlertSweeper?: NodeJS.Timeout;
  __plannedAlertBusy?: boolean;
};

/** Starts the 15 s sweeper (idempotent across HMR). Independent of the digest ticker: timers run on any day. */
export function startPlannedAlertSweeper() {
  if (g.__plannedAlertSweeper) clearInterval(g.__plannedAlertSweeper);
  g.__plannedAlertSweeper = setInterval(async () => {
    if (g.__plannedAlertBusy) return;
    g.__plannedAlertBusy = true;
    try {
      await claimDuePlannedAlerts();
      await autoPauseDueTimers();
    } catch (e) {
      console.warn("[planned-alert] sweep failed:", (e as Error).message);
    } finally {
      g.__plannedAlertBusy = false;
    }
  }, SWEEP_MS);
  g.__plannedAlertSweeper.unref?.();
}
