import type { TaskPriority, TaskStatus } from "./types";

export const statusColor: Record<TaskStatus, string> = {
  "To Do": "bg-transparent text-status-todo border-input",
  "In Progress": "bg-transparent text-status-progress border-input",
  "In Review": "bg-transparent text-status-inreview border-input",
  Blocked: "bg-transparent text-status-blocked border-status-blocked/40",
  "On Hold": "bg-transparent text-status-hold border-status-hold/35",
  Completed: "bg-transparent text-status-completed border-input",
};

export const priorityColor: Record<TaskPriority, string> = {
  High: "bg-transparent text-priority-high border-input",
  Medium: "bg-transparent text-priority-medium border-input",
  Low: "bg-transparent text-priority-low border-input",
};

export const priorityDot: Record<TaskPriority, string> = {
  High: "bg-priority-high",
  Medium: "bg-priority-medium",
  Low: "bg-priority-low",
};

export const leaveColor: Record<string, string> = {
  planned: "bg-card text-foreground border-border hover:bg-muted/50",
  tentative: "bg-card text-foreground border-dashed border-border hover:bg-muted/50",
  sick: "bg-card text-foreground border-border hover:bg-muted/50",
  wfh: "bg-card text-foreground border-border hover:bg-muted/50",
  half_day: "bg-card text-foreground border-border hover:bg-muted/50",
  paid: "bg-card text-foreground border-border hover:bg-muted/50",
};

export const leaveDot: Record<string, string> = {
  planned: "bg-purple-400",
  tentative: "bg-orange-400",
  sick: "bg-amber-400",
  wfh: "bg-sky-400",
  half_day: "bg-emerald-400",
  paid: "bg-blue-400",
};



