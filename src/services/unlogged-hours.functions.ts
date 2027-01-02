/**
 * "Pending / Unlogged": a person's own completed tasks with no hours, no timer and no EOD entry.
 * Both functions work on the caller's tasks only, also for managers and admins.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { withUser } from "@/integrations/postgres/query.server";
import { UNLOGGED_SINCE } from "@/lib/task-reporting-config";

export interface UnloggedTask {
  id: string;
  task_code: string | null;
  task_name: string;
  day: string;
}

const DAY_SQL = `COALESCE(t.due_date, (t.completed_at AT TIME ZONE 'Asia/Kolkata')::date, (t.created_at AT TIME ZONE 'Asia/Kolkata')::date)`;

/** $1 = the caller, $2 = the first day looked at. */
const UNLOGGED_WHERE = `t.assigned_to = $1
  AND t.status = 'Completed'
  AND ${DAY_SQL} >= $2
  AND COALESCE(t.actual_hours, 0) = 0
  AND COALESCE(t.system_hours, 0) = 0
  AND NOT EXISTS (SELECT 1 FROM public.task_worklogs w WHERE w.task_id = t.id AND GREATEST(w.system_hours, w.logged_hours) > 0)
  AND NOT EXISTS (SELECT 1 FROM public.task_eod_submissions e WHERE e.task_id = t.id)`;

export const listMyUnloggedTasksFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const rows = await withUser(context.userId, async (client) => {
      const res = await client.query<UnloggedTask>(
        `SELECT t.id, t.task_code, t.task_name, ${DAY_SQL}::text AS day
           FROM public.tasks t
          WHERE ${UNLOGGED_WHERE}
          ORDER BY day DESC`,
        [context.userId, UNLOGGED_SINCE],
      );
      return res.rows;
    });
    return rows;
  });

export const logMyUnloggedHoursFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { taskId: string; hours: number; noHours: boolean }) =>
    z
      .object({ taskId: z.string().uuid(), hours: z.number().min(0).max(24), noHours: z.boolean() })
      .refine((v) => v.noHours !== v.hours > 0, { message: "Please enter logged hours" })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (data.noHours === data.hours > 0) throw new Error("Please enter logged hours");
    await withUser(context.userId, async (client) => {
      const own = await client.query(
        `SELECT t.id FROM public.tasks t WHERE ${UNLOGGED_WHERE} AND t.id = $3 FOR UPDATE`,
        [context.userId, UNLOGGED_SINCE, data.taskId],
      );
      if (!own.rows.length) throw new Error("This is not one of your unlogged tasks.");
      if (!data.noHours) {
        await client.query(`UPDATE public.tasks SET actual_hours = $1, updated_by = $2 WHERE id = $3`, [
          data.hours,
          context.userId,
          data.taskId,
        ]);
      }
      // The EOD entry records the answer; 0h means "confirmed, no hours".
      await client.query(
        `INSERT INTO public.task_eod_submissions (task_id, user_id, progress_status, actual_hours)
         VALUES ($1, $2, 'done', $3)
         ON CONFLICT (task_id, user_id, submission_date)
         DO UPDATE SET actual_hours = EXCLUDED.actual_hours, submitted_at = now()`,
        [data.taskId, context.userId, data.hours],
      );
    });
    return { ok: true };
  });
