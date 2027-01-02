/** Hours and leave behind the Member Capacity and Project Hours reports. Pure functions only. */
import { attributeHours, type AttributableTask, type AttributionContext } from "@/lib/hours-attribution";
import { dayHours, type DatedLeave } from "@/lib/month-hours";
import { addDays, type LoadContext } from "@/lib/workload-rules";

export interface ReportTask extends AttributableTask {
  id: string;
  project_label: string;
}

/** One task's counted hours for one person in the period: what the drill-down lists show. */
export interface TaskHours {
  taskId: string;
  userId: string;
  projectName: string;
  hours: number;
  timer: number;
}

export function taskHoursBetween(
  tasks: readonly ReportTask[],
  userIds: ReadonlySet<string>,
  from: string,
  to: string,
  ctx: AttributionContext,
): TaskHours[] {
  const out = new Map<string, TaskHours>();
  for (const task of tasks) {
    for (const e of attributeHours(task, ctx)) {
      if (!userIds.has(e.userId) || e.day < from || e.day > to) continue;
      const key = `${task.id}|${e.userId}`;
      const row =
        out.get(key) ?? { taskId: task.id, userId: e.userId, projectName: task.project_label, hours: 0, timer: 0 };
      row.hours += e.hours;
      row.timer += e.timer;
      out.set(key, row);
    }
  }
  return [...out.values()];
}

/** Approved leave hours of one person, counted the same way as on the Calendar. */
export function leaveHoursBetween(
  leaves: readonly DatedLeave[],
  from: string,
  to: string,
  ctx: LoadContext,
): number {
  let hours = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const d = dayHours(day, [], leaves, ctx);
    if (d.kind === "leave") hours += ctx.rules.dailyHours;
    else if (d.isHalfDay) hours += ctx.rules.dailyHours / 2;
  }
  return hours;
}
