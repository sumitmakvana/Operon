import React, { useState } from "react";
import { Plus } from "lucide-react";
import { StatusGlyph } from "./StatusGlyph";
import { TaskCard } from "./TaskCard";
import type { Profile, Task, TaskStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { isTaskCompletedToday } from "@/lib/task-date-utils";
import { tasksService, TaskConflictError } from "@/services/tasks";
import { completeEodStore } from "@/services/complete-eod-store";
import { ActiveTaskConflictModal } from "./ActiveTaskConflictModal";
import { toast } from "sonner";
import { submitBlocker } from "@/lib/review";
import { reviewSubmitStore } from "@/services/review-submit-store";

interface KanbanBoardProps {
  tasks: Task[];
  profiles: Profile[];
  userId: string;
  isManager: boolean;
  onChanged: () => void;
  onAddTask?: (initialStatus?: TaskStatus) => void;
  completedTodayOnly?: boolean;
  /** Stretch the columns to the bottom of the screen (Tasks page). */
  fillHeight?: boolean;
}

export function KanbanBoard({
  tasks,
  profiles,
  userId,
  isManager,
  onChanged,
  onAddTask,
  completedTodayOnly = true,
  fillHeight = false,
}: KanbanBoardProps) {
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dropTargetStatus, setDropTargetStatus] = useState<TaskStatus | null>(null);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [existingActiveTask, setExistingActiveTask] = useState<Task | null>(null);
  const [pendingActiveTask, setPendingActiveTask] = useState<Task | null>(null);
  const [switchBusy, setSwitchBusy] = useState(false);

  // Visible board columns. In Review is its own column: tasks enter it via "Send for review"
  // and leave it through the reviewer's Approve / Request changes.
  const columns: { key: TaskStatus; label: string }[] = [
    { key: "In Progress", label: "In Progress" },
    { key: "In Review", label: "In Review" },
    { key: "To Do", label: "To Do" },
    { key: "Blocked", label: "Blocked / On Hold" },
    { key: "Completed", label: "Completed" },
  ];

  const finishDrag = () => {
    setDraggingTaskId(null);
    setDropTargetStatus(null);
  };

  const handleDropStatus = async (task: Task, status: TaskStatus) => {
    if (!userId || task.status === status) return;

    if (task.status === "In Review") {
      toast.info("This task is in review. The reviewer must approve it or request changes.");
      return;
    }
    if (status === "In Review") {
      const blocker = submitBlocker(task, { userId, isManager });
      if (blocker) {
        toast.error(blocker);
        return;
      }
      // The assignee confirms their logged hours before the task goes to the reviewer.
      reviewSubmitStore.open(task, "submit", onChanged);
      return;
    }

    if (status === "Completed") {
      completeEodStore.open(task, onChanged);
      return;
    }

    try {
      if (status === "In Progress") {
        const currentActive = await tasksService.getActiveTask(userId);
        if (currentActive && currentActive.id !== task.id) {
          setExistingActiveTask(currentActive);
          setPendingActiveTask(task);
          setConflictModalOpen(true);
          return;
        }
      }

      await tasksService.setStatus(task, status, userId);
      toast.success(`${task.task_code} moved to ${status}`);
      onChanged();
    } catch (error) {
      if (error instanceof TaskConflictError) {
        toast.error(error.message);
        onChanged();
      } else {
        toast.error((error as Error).message || "Failed to update task status");
      }
    }
  };

  const handleConfirmSwitch = async () => {
    if (!existingActiveTask || !pendingActiveTask || !userId) return;

    setSwitchBusy(true);
    try {
      await tasksService.switchActiveTask(existingActiveTask, pendingActiveTask, userId);
      toast.success(
        `Stopped ${existingActiveTask.task_code || "active task"} - Started ${
          pendingActiveTask.task_code || "new task"
        }`,
      );
      setConflictModalOpen(false);
      setExistingActiveTask(null);
      setPendingActiveTask(null);
      onChanged();
    } catch (error) {
      if (error instanceof TaskConflictError) {
        toast.error(error.message);
        onChanged();
      } else {
        toast.error((error as Error).message || "Failed to switch active task");
      }
    } finally {
      setSwitchBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* One row of columns; scrolls sideways when the screen is too narrow */}
      <div
        className={cn(
          "flex w-full select-none flex-col gap-2 pb-1 sm:flex-row sm:items-stretch sm:overflow-x-auto",
          fillHeight ? "sm:min-h-[calc(100dvh-180px)]" : "sm:min-h-[22rem]",
        )}
      >
        {columns.map((col) => {
          const colTasks = tasks.filter((t) => {
            if (col.key === "To Do") return t.status === "To Do" || !t.status;
            if (col.key === "In Progress") return t.status === "In Progress";
            if (col.key === "In Review") return t.status === "In Review";
            if (col.key === "Completed") {
              return completedTodayOnly ? isTaskCompletedToday(t) : t.status === "Completed";
            }
            if (col.key === "Blocked") return t.status === "Blocked" || t.status === "On Hold";
            return false;
          });

          return (
            <div
              key={col.key}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setDropTargetStatus(col.key);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setDropTargetStatus((current) => (current === col.key ? null : current));
                }
              }}
              onDrop={async (event) => {
                event.preventDefault();
                const taskId = event.dataTransfer.getData("text/plain") || draggingTaskId;
                finishDrag();
                const droppedTask = tasks.find((task) => task.id === taskId);
                if (droppedTask) {
                  await handleDropStatus(droppedTask, col.key);
                }
              }}
              className={cn(
                "flex w-full min-w-0 flex-col gap-2 rounded-lg bg-card/60 p-1.5 transition-colors sm:min-w-[11.5rem] sm:flex-1",
                dropTargetStatus === col.key && "bg-raised ring-1 ring-ring",
              )}
            >
              <div className="flex h-8 items-center gap-2 px-1.5">
                <StatusGlyph status={col.key} className="h-3.5 w-3.5" />
                <span className="min-w-0 text-[13px] font-medium leading-tight text-foreground">{col.label}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{colTasks.length}</span>
                {col.key !== "In Review" && (
                  <button
                    type="button"
                    onClick={() => onAddTask?.(col.key)}
                    aria-label={`Add task to ${col.label}`}
                    className="ml-auto grid h-6 w-6 cursor-pointer place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Column Cards List */}
              <div className="space-y-2 sm:min-h-24">
                {colTasks.map((t) => (
                  <div
                    key={t.id}
                    draggable={!!userId}
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", t.id);
                      setDraggingTaskId(t.id);
                    }}
                    onDragEnd={finishDrag}
                    className={cn(
                      "rounded-xl outline-none focus-visible:ring-1 focus-visible:ring-primary",
                      draggingTaskId === t.id && "opacity-50",
                    )}
                  >
                    <TaskCard
                      task={t}
                      assignee={profiles.find((p) => p.id === t.assigned_to)}
                      profiles={profiles}
                      userId={userId}
                      canManage={isManager}
                      onChanged={onChanged}
                      hideStatusBadge={true}
                    />
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <ActiveTaskConflictModal
        open={conflictModalOpen}
        onOpenChange={(open) => {
          setConflictModalOpen(open);
          if (!open) {
            setExistingActiveTask(null);
            setPendingActiveTask(null);
          }
        }}
        activeTask={existingActiveTask}
        newTask={pendingActiveTask}
        onConfirm={handleConfirmSwitch}
        isSubmitting={switchBusy}
      />
    </div>
  );
}
