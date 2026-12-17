import { cn } from "@/lib/utils";
import { completionLabels, type ReportTaskLike } from "@/lib/task-reporting-config";

const BASE =
  "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium leading-none whitespace-nowrap";

/** Late / Backlog badges for a completed task. Renders nothing for anything else. */
export function CompletionBadges({ task, className }: { task: ReportTaskLike; className?: string }) {
  const { late, backlog } = completionLabels(task);
  if (!late && !backlog) return null;
  return (
    <span className={cn("inline-flex items-center gap-1.5 flex-wrap", className)}>
      {late && (
        <span
          title={late.title}
          className={cn(
            BASE,
            "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300",
          )}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-rose-500 dark:bg-rose-400" />
          {late.label}
        </span>
      )}
      {backlog && (
        <span
          title={backlog.title}
          className={cn(
            BASE,
            "border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:border-indigo-400/30 dark:bg-indigo-400/10 dark:text-indigo-300",
          )}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 dark:bg-indigo-400" />
          {backlog.label}
        </span>
      )}
    </span>
  );
}
