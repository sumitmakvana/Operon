import { cn } from "@/lib/utils";
import type { TaskStatus } from "@/lib/types";

const SHAPES: Record<TaskStatus, React.ReactNode> = {
  "To Do": <circle cx="7" cy="7" r="5.5" />,
  "In Progress": (
    <>
      <circle cx="7" cy="7" r="5.5" />
      <path d="M7 3.5a3.5 3.5 0 0 1 0 7Z" fill="currentColor" stroke="none" />
    </>
  ),
  "In Review": (
    <>
      <circle cx="7" cy="7" r="5.5" />
      <path d="M7 7V3.5A3.5 3.5 0 1 1 3.5 7Z" fill="currentColor" stroke="none" />
    </>
  ),
  Blocked: (
    <>
      <circle cx="7" cy="7" r="5.5" />
      <path d="M4.5 7h5" />
    </>
  ),
  "On Hold": (
    <>
      <circle cx="7" cy="7" r="5.5" />
      <path d="M5.6 5v4M8.4 5v4" />
    </>
  ),
  Completed: (
    <>
      <circle cx="7" cy="7" r="6" fill="currentColor" />
      <path d="m4.3 7.2 1.9 1.9 3.6-3.8" style={{ stroke: "var(--background)" }} />
    </>
  ),
};

const TONE: Partial<Record<TaskStatus, string>> = {
  Blocked: "text-status-blocked",
  "On Hold": "text-status-hold",
  Completed: "text-status-completed",
};

/** Small status circle shown beside a status name. Decorative: the name carries the meaning. */
export function StatusGlyph({ status, className }: { status: TaskStatus; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" className={cn("ux4g-icon h-3 w-3 shrink-0", TONE[status], className)}>
      {SHAPES[status]}
    </svg>
  );
}
