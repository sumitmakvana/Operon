import { cn } from "@/lib/utils";
import { priorityColor } from "@/lib/colors";
import type { TaskPriority } from "@/lib/types";

const BARS: Record<TaskPriority, number> = { Low: 1, Medium: 2, High: 3 };

/** Signal bars for a priority. Decorative: show or announce the name next to it. */
export function PriorityBars({ priority, className }: { priority: TaskPriority; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 14 14" className={cn("ux4g-icon h-3 w-3 shrink-0", priority === "High" && "text-priority-high", className)}>
      {[0, 1, 2].map((i) => (
        <rect key={i} x={1.5 + i * 4} y={8 - i * 3} width="3" height={5 + i * 3} rx="1" fill="currentColor" opacity={i < BARS[priority] ? 1 : 0.25} />
      ))}
    </svg>
  );
}

export function PriorityBadge({ priority, className }: { priority: TaskPriority; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
        priorityColor[priority],
        className,
      )}
    >
      <PriorityBars priority={priority} />
      {priority}
    </span>
  );
}
