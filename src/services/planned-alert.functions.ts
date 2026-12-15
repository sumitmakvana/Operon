import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { withUser } from "@/integrations/postgres/query.server";
import { claimPlannedAlert, type ClaimResult } from "@/lib/planned-alert.server";

/** The running task of the signed-in user, with what the alert watcher needs. */
export interface RunningTaskAlertInfo {
  id: string;
  task_code: string | null;
  task_name: string;
  status: string;
  version: number;
  planned_hours: number | null;
  actual_hours: number | null;
  system_hours: number | null;
  started_at: string;
  planned_alert_at: string | null;
  auto_pause_at: string | null;
  /** Server clock at read time, so the client can correct for clock skew. */
  server_now: string;
}

/**
 * The caller's running task (at most one: single active timer per user). Used on load / reload /
 * realtime change so every tab shows the same alert state.
 */
export const getRunningTaskAlertFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<RunningTaskAlertInfo | null> => {
    return withUser(context.userId, async (client) => {
      const res = await client.query<RunningTaskAlertInfo>(
        `SELECT id, task_code, task_name, status::text AS status, version,
                planned_hours::float8 AS planned_hours, actual_hours::float8 AS actual_hours,
                COALESCE(system_hours, 0)::float8 AS system_hours,
                started_at::text AS started_at,
                planned_alert_at::text AS planned_alert_at, auto_pause_at::text AS auto_pause_at,
                NOW()::text AS server_now
           FROM public.tasks
          WHERE assigned_to = $1 AND started_at IS NOT NULL AND status <> 'Completed'
          ORDER BY updated_at DESC
          LIMIT 1`,
        [context.userId],
      );
      return res.rows[0] ?? null;
    });
  });

/** Raise the alert for a task if its plan has been reached. Idempotent; the first caller wins. */
export const claimPlannedAlertFn = createServerFn({ method: "POST" })
  .validator((d: { taskId: string }) => z.object({ taskId: z.string().uuid() }).parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }): Promise<ClaimResult> => {
    return withUser(context.userId, (client) =>
      claimPlannedAlert(client, data.taskId, context.userId),
    );
  });
