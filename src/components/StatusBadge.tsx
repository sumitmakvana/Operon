import { cn } from "@/lib/utils";
import { statusColor } from "@/lib/colors";
import type { TaskStatus } from "@/lib/types";
import { Palmtree, Pause } from "lucide-react";
import { StatusGlyph } from "@/components/StatusGlyph";

export function StatusBadge({
  status,
  reason,
  className,
  timerRunning,
}: {
  status: TaskStatus;
  reason?: string | null;
  className?: string;
  /** Pass the task's timer state. When an In Progress task has its timer stopped, a "Timer paused" hint is shown. */
  timerRunning?: boolean | null;
}) {
  const isLeave =
    status === "On Hold" &&
    ((reason && reason.toLowerCase().includes("leave")) || (status as string)?.toLowerCase().includes("leave"));

  if (isLeave) {
    let subReason = reason || "";
    if (subReason.toLowerCase().startsWith("on leave")) {
      subReason = subReason.replace(/^on leave\s*/i, "").replace(/^\(|\)$/g, "").trim();
    }

    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium bg-amber-500/10 text-amber-300/90 border-amber-500/25",
          className,
        )}
        title={reason ? `On Leave: ${reason}` : "On Leave (Timer Paused)"}
      >
        <Palmtree className="h-3 w-3 shrink-0 text-amber-400/80" />
        <span>On Leave</span>
        {subReason && (
          <span className="opacity-80 font-normal border-l border-amber-500/20 pl-1 ml-0.5 max-w-[130px] truncate text-[11px]">
            ({subReason})
          </span>
        )}
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
        statusColor[status],
        className,
      )}
      title={reason ? `${status}: ${reason}` : status === "In Progress" && timerRunning === false ? "In Progress - timer is paused" : status}
    >
      <StatusGlyph status={status} />
      <span>{status}</span>
      {status === "In Progress" && timerRunning === false && (
        <span className="inline-flex items-center gap-0.5 font-normal text-amber-400 border-l border-amber-500/30 pl-1 ml-0.5 whitespace-nowrap">
          <Pause className="h-2.5 w-2.5" /> Timer paused
        </span>
      )}
      {status === "On Hold" && reason && (
        <span className="opacity-90 font-normal border-l border-amber-500/30 pl-1 ml-0.5 max-w-[130px] truncate">
          ({reason})
        </span>
      )}
    </span>
  );
}
