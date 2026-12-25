import { useEffect, useState, useRef, useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  DropdownMenuPortal,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Play,
  Pause,
  PauseCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  AlertOctagon,
  MoreHorizontal,
  Clock,
  User as UserIcon,
  Send,
  History,
  Pencil,
  Trash2,
  Loader2,
  Copy,
  FileText,
  ChevronDown,
  ChevronUp,
  Paperclip,
  Image as ImageIcon,
  Check,
  Plus,
  Flag,
  X,
  ChevronRight,
  Mail,
  MessageSquare,
  UserCheck,
} from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import { StatusGlyph } from "./StatusGlyph";
import { PriorityBadge, PriorityBars } from "./PriorityBadge";
import { BlockerDialog } from "./BlockerDialog";
import { OnHoldDialog } from "./OnHoldDialog";
import { BlockerAge } from "./BlockerAge";
import { CarryForwardBadge } from "./CarryForwardBadge";
import { TaskHistorySheet } from "./TaskHistorySheet";
import { WorkItemTypeBadge } from "./WorkItemTypeBadge";
import { TaskFormDialog } from "./TaskFormDialog";
import { TaskDetailModal } from "./TaskDetailModal";
import { ImagePreviewModal } from "./ImagePreviewModal";
import { ActiveTaskConflictModal } from "./ActiveTaskConflictModal";
import { inlineCompleteStore } from "@/services/inline-complete-store";
import { TaskHoursBadges } from "./TaskHoursBadges";
import { formatHoursMins, parseHoursOrMins, formatDate, isOverdue, getDefaultStartDate, parseLocalYYYYMMDD, toLocalISO } from "@/lib/format";
import type { Profile, Task, TaskStatus, WorkItemType } from "@/lib/types";
import { assignable } from "@/lib/people";
import { cn } from "@/lib/utils";
import { tasksService, TaskConflictError } from "@/services/tasks";
import { taskEodService } from "@/services/task-eod";
import { carryForwardService } from "@/services/carry-forward";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { ReviewActions } from "./review/ReviewActions";
import { ReviewPanel } from "./review/ReviewPanel";
import { reviewSubmitStore } from "@/services/review-submit-store";
import { CompletionBadges } from "@/components/CompletionBadges";

export function TaskCard({
  task,
  rank,
  assignee,
  userId,
  profiles,
  workItemTypes = [],
  canManage = false,
  onChanged,
  compact,
  selected = false,
  onSelectToggle,
  hideStatusBadge = false,
  variant = "card",
}: {
  task: Task;
  rank?: number;
  assignee?: Profile;
  userId: string;
  profiles: Profile[];
  workItemTypes?: WorkItemType[];
  /** Set true for managers/admins to expose reassign + hold actions. */
  canManage?: boolean;
  onChanged: () => void;
  compact?: boolean;
  selected?: boolean;
  onSelectToggle?: () => void;
  hideStatusBadge?: boolean;
  /** "row" is the compact one-line list layout; it uses the same controls as the card. */
  variant?: "card" | "row";
}) {
  const [blockOpen, setBlockOpen] = useState(false);
  const [onHoldOpen, setOnHoldOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [existingActiveTask, setExistingActiveTask] = useState<Task | null>(null);
  const [switchBusy, setSwitchBusy] = useState(false);

  const planned = Number(task.planned_hours ?? 0);
  const currentActual = Number(task.actual_hours ?? 0);

  const creator = useMemo(() => {
    if (!task.created_by) return null;
    return profiles.find((p) => p.id === task.created_by) || null;
  }, [task.created_by, profiles]);

  const [completeModalOpen, setCompleteModalOpen] = useState(false);
  const [inlineHours, setInlineHours] = useState<string>("");
  const [inlineNote, setInlineNote] = useState<string>("");
  const [inlineBusy, setInlineBusy] = useState(false);

  const openCompleteModal = () => {
    if (task.status === "In Review") {
      toast.info("This task is in review. The reviewer completes it by approving.");
      return;
    }
    const runningSys = (task as any).started_at
      ? Math.min(8.0, Math.max(0, (Date.now() - new Date((task as any).started_at).getTime()) / 3600000))
      : 0;
    
    // Default fill calculation:
    // If timer is running, use runningSys.
    // If task has 0 actual hours logged so far, fallback to planned hours.
    // If task ALREADY has actual hours logged, default to 0 to prevent double-logging.
    const fillVal = runningSys > 0 
      ? runningSys 
      : (currentActual === 0 ? (planned > 0 ? planned : 0) : 0);

    setInlineHours(fillVal > 0 ? formatHoursMins(fillVal) : "0");
    setInlineNote("");
    setCompleteModalOpen(true);
  };
  const [descOpen, setDescOpen] = useState(false);
  const descTimerRef = useRef<NodeJS.Timeout | null>(null);

  const handleDescEnter = () => {
    if (descTimerRef.current) clearTimeout(descTimerRef.current);
    setDescOpen(true);
  };

  const handleDescLeave = () => {
    descTimerRef.current = setTimeout(() => {
      setDescOpen(false);
    }, 150);
  };

  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [expandedRemarks, setExpandedRemarks] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFileName, setPreviewFileName] = useState<string | null>(null);

  const overdue = isOverdue(task.due_date, task.status);
  const isOwner = task.assigned_to === userId;
  const canAct = true;
  const needsSplit = !!task.project_name?.includes("|");

  const handleError = (e: unknown) => {
    if (e instanceof TaskConflictError) {
      toast.error(e.message);
      onChanged();
    } else {
      toast.error((e as Error).message);
    }
  };

  const setStatus = async (s: TaskStatus, extras = {}) => {
    // Sending for review goes through the dialog where the assignee confirms logged hours.
    if (s === "In Review") {
      reviewSubmitStore.open(task, "submit", onChanged);
      return;
    }
    try {
      if (s === "In Progress" && userId) {
        const currentActive = await tasksService.getActiveTask(userId);
        if (currentActive && currentActive.id !== task.id) {
          setExistingActiveTask(currentActive);
          setConflictModalOpen(true);
          return;
        }
      }
      await tasksService.setStatus(task, s, userId, extras);
      toast.success(`${task.task_code} set to ${s}`);
      onChanged();
    } catch (e) {
      handleError(e);
    }
  };

  const handleStartOrResumeWithCheck = async () => {
    if (!userId) return;
    if (task.status === "In Review") {
      toast.info("This task is in review. Changes must be requested before work can resume.");
      return;
    }
    try {
      const currentActive = await tasksService.getActiveTask(userId);
      if (currentActive && currentActive.id !== task.id) {
        setExistingActiveTask(currentActive);
        setConflictModalOpen(true);
        return;
      }
      await tasksService.resumeTimer(task, userId);
      toast.success("Timer started");
      onChanged();
    } catch (e) {
      handleError(e);
    }
  };

  // Carry Forward → Tomorrow: only for In Progress tasks that are still due today or earlier.
  const [carryBusy, setCarryBusy] = useState(false);
  const canCarryWithTimer =
    isOwner && task.status === "In Progress" && !!task.due_date && task.due_date <= toLocalISO(new Date());

  const handleCarryWithTimer = async () => {
    if (carryBusy) return;
    setCarryBusy(true);
    try {
      await carryForwardService.carryWithTimer(task);
      toast.success(`${task.task_code} carried forward to tomorrow · hours saved`);
      onChanged();
    } catch (e) {
      handleError(e);
    } finally {
      setCarryBusy(false);
    }
  };

  const handleConfirmSwitch = async () => {
    if (!existingActiveTask || !userId) return;
    setSwitchBusy(true);
    try {
      await tasksService.switchActiveTask(existingActiveTask, task, userId);
      toast.success(`Stopped ${existingActiveTask.task_code} · Started ${task.task_code}`);
      setConflictModalOpen(false);
      onChanged();
    } catch (e) {
      handleError(e);
    } finally {
      setSwitchBusy(false);
    }
  };

  const handleInlineSubmit = async () => {
    if (!userId) return;
    setInlineBusy(true);
    try {
      const hrs = parseHoursOrMins(inlineHours) || 0;
      await tasksService.setStatus(task, "Completed", userId);
      if (hrs > 0 || inlineNote.trim()) {
        await taskEodService.submit(task.id, "done", hrs, inlineNote.trim() || null);
      }
      toast.success(`${task.task_code} completed · ${formatHoursMins(hrs)} logged`);
      setCompleteModalOpen(false);
      onChanged();
    } catch (e) {
      handleError(e);
    } finally {
      setInlineBusy(false);
    }
  };

  const transfer = async (newUserId: string) => {
    try {
      await tasksService.transfer(task, newUserId, userId);
      toast.success("Transferred");
      onChanged();
    } catch (e) {
      handleError(e);
    }
  };

  const row = variant === "row";

  const quickActions = (
        <div
          className={cn(
            "flex items-center gap-1 rounded-lg z-20 transition-opacity duration-150",
            row ? "sm:absolute sm:right-full sm:mr-2 sm:top-1/2 sm:-translate-y-1/2 sm:bg-popover sm:border sm:border-border sm:p-0.5" : "absolute right-2 top-2 p-1 bg-popover border border-border",
            completeModalOpen ? "opacity-100 pointer-events-auto" : "opacity-100 pointer-events-auto md:opacity-0 md:pointer-events-none md:group-hover:opacity-100 md:group-hover:pointer-events-auto md:focus-within:opacity-100 md:focus-within:pointer-events-auto"
          )}
        >
          <TooltipProvider delayDuration={100}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (completeModalOpen) {
                      setCompleteModalOpen(false);
                    } else {
                      openCompleteModal();
                    }
                  }}
                  className={cn(
                    "h-6 w-6 grid place-items-center rounded transition-colors cursor-pointer",
                    completeModalOpen
                      ? "bg-emerald-500/20 text-emerald-400"
                      : "hover:bg-accent text-slate-300 hover:text-emerald-400"
                  )}
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="top" className="bg-secondary text-slate-100 border border-slate-700 text-[11px] font-medium py-1 px-2 z-50">
                {completeModalOpen ? "Close complete panel" : "Mark complete"}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          {/* Start/Resume or Pause Timer Button (replaces + button) */}
          <TooltipProvider delayDuration={100}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (task.status === "In Progress" && task.started_at && userId) {
                      try {
                        await tasksService.pauseTimer(task, userId);
                        toast.success("Timer paused");
                        onChanged();
                      } catch (err: any) {
                        toast.error(err?.message || "Failed to pause timer");
                      }
                    } else {
                      handleStartOrResumeWithCheck();
                    }
                  }}
                  className={cn(
                    "h-6 w-6 grid place-items-center rounded hover:bg-accent transition-colors",
                    task.started_at ? "text-amber-400 hover:text-amber-300" : "text-blue-400 hover:text-blue-300"
                  )}
                >
                  {task.started_at ? (
                    <Pause className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current" />
                  )}
                </button>
              </TooltipTrigger>
              <TooltipContent side="top" className="bg-secondary text-slate-100 border border-slate-700 text-[11px] font-medium py-1 px-2 z-50">
                {task.started_at ? "Pause timer" : "Start timer"}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          <TooltipProvider delayDuration={100}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFormOpen(true);
                  }}
                  className="h-6 w-6 grid place-items-center rounded hover:bg-accent text-slate-300 hover:text-amber-400 transition-colors"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="top" className="bg-secondary text-slate-100 border border-slate-700 text-[11px] font-medium py-1 px-2 z-50">
                Rename / Edit
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                onClick={(e) => e.stopPropagation()}
                className="h-6 w-6 grid place-items-center rounded hover:bg-accent text-slate-300 transition-colors"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" side="bottom" sideOffset={4} className="w-52 max-h-64 overflow-y-auto z-50">
              <DropdownMenuItem onClick={() => setDetailModalOpen(true)}>
                <FileText className="mr-2 h-3.5 w-3.5 text-foreground" /> View full details
              </DropdownMenuItem>
              {canAct && (
                <DropdownMenuItem onClick={() => setFormOpen(true)}>
                  <Pencil className="mr-2 h-3.5 w-3.5" /> Edit task
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setDuplicateOpen(true)}>
                <Copy className="mr-2 h-3.5 w-3.5" /> Duplicate task
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setHistoryOpen(true)}>
                <History className="mr-2 h-3.5 w-3.5" /> History & comments
              </DropdownMenuItem>
              {canAct && task.status === "In Progress" && task.started_at && (
                <DropdownMenuItem
                  onClick={async () => {
                    if (!userId) return;
                    try {
                      await tasksService.pauseTimer(task, userId);
                      toast.success("Timer paused");
                      onChanged?.();
                    } catch (err: any) {
                      toast.error(err?.message || "Failed to pause timer");
                    }
                  }}
                >
                  <Pause className="mr-2 h-3.5 w-3.5" /> Pause timer
                </DropdownMenuItem>
              )}
              {canAct && task.status === "In Progress" && !task.started_at && (
                <DropdownMenuItem onClick={() => handleStartOrResumeWithCheck()}>
                  <Play className="mr-2 h-3.5 w-3.5" /> Resume timer
                </DropdownMenuItem>
              )}
              {canCarryWithTimer && (
                <DropdownMenuItem disabled={carryBusy} onClick={handleCarryWithTimer}>
                  <ArrowRight className="mr-2 h-3.5 w-3.5" /> Carry Forward → Tomorrow
                </DropdownMenuItem>
              )}
              {canAct && task.status !== "On Hold" && task.status !== "Completed" && (
                <DropdownMenuItem onClick={() => setOnHoldOpen(true)}>
                  <PauseCircle className="mr-2 h-3.5 w-3.5" /> Put on hold
                </DropdownMenuItem>
              )}
              {canAct && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                      <Send className="mr-2 h-3.5 w-3.5" /> Transfer to
                    </DropdownMenuSubTrigger>
                    <DropdownMenuPortal>
                      <DropdownMenuSubContent className="max-h-64 overflow-y-auto">
                        {assignable(profiles)
                          .filter((p) => p.id !== task.assigned_to)
                          .map((p) => (
                            <DropdownMenuItem key={p.id} onClick={() => transfer(p.id)}>
                              <Send className="mr-2 h-3.5 w-3.5" /> {p.display_name}
                            </DropdownMenuItem>
                          ))}
                      </DropdownMenuSubContent>
                    </DropdownMenuPortal>
                  </DropdownMenuSub>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={async () => {
                      if (confirm("Are you sure you want to delete this task?")) {
                        try {
                          await tasksService.delete(task.id);
                          toast.success("Task deleted successfully");
                          onChanged();
                        } catch (err) {
                          toast.error((err as Error).message);
                        }
                      }
                    }}
                    className="text-destructive focus:text-destructive focus:bg-destructive/10 cursor-pointer"
                  >
                    <Trash2 className="mr-2 h-3.5 w-3.5" /> Delete task
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
  );

  const avatarControl = (
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      onClick={(e) => e.stopPropagation()}
                      className="relative shrink-0 group/avatar cursor-pointer flex items-center gap-1"
                    >
                      {creator && creator.id !== assignee?.id ? (
                        <>
                          <TooltipProvider delayDuration={100}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Avatar className="h-5 w-5 border border-amber-500/50 bg-amber-500/10 shrink-0">
                                  {creator.avatar_url ? (
                                    <AvatarImage src={creator.avatar_url} />
                                  ) : (
                                    <AvatarFallback className="text-[9px] font-semibold text-amber-300 bg-amber-950/60">
                                      {(creator.display_name.trim().split(/\s+/).length >= 2 ? (creator.display_name.trim().split(/\s+/)[0][0] + creator.display_name.trim().split(/\s+/).slice(-1)[0][0]).toUpperCase() : creator.display_name.slice(0, 2).toUpperCase())}
                                    </AvatarFallback>
                                  )}
                                </Avatar>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="bg-secondary text-amber-300 border border-amber-500/30 text-[11px] font-medium py-1 px-2 z-50">
                                Assigned by {creator.display_name}
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>

                          <ArrowRight className="h-2.5 w-2.5 text-slate-500 shrink-0" />

                          <TooltipProvider delayDuration={100}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Avatar className="h-5 w-5 border border-slate-700 bg-slate-800 shrink-0">
                                  {assignee?.avatar_url ? (
                                    <AvatarImage src={assignee.avatar_url} />
                                  ) : (
                                    <AvatarFallback className="text-[9px] font-semibold text-slate-200 bg-slate-700">
                                      {assignee ? (assignee.display_name.trim().split(/\s+/).length >= 2 ? (assignee.display_name.trim().split(/\s+/)[0][0] + assignee.display_name.trim().split(/\s+/).slice(-1)[0][0]).toUpperCase() : assignee.display_name.slice(0, 2).toUpperCase()) : "U"}
                                    </AvatarFallback>
                                  )}
                                </Avatar>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="bg-secondary text-slate-100 border border-slate-700 text-[11px] font-medium py-1 px-2 z-50">
                                Assignee: {assignee?.display_name || "Unassigned"}{assignee?.is_active === false ? " (Deactivated)" : ""}
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        </>
                      ) : (
                        <Avatar className="h-5 w-5 border border-slate-700 bg-slate-800 shrink-0">
                          {assignee?.avatar_url ? (
                            <AvatarImage src={assignee.avatar_url} />
                          ) : (
                            <AvatarFallback className="text-[9px] font-semibold text-slate-200 bg-slate-700">
                              {assignee ? (assignee.display_name.trim().split(/\s+/).length >= 2 ? (assignee.display_name.trim().split(/\s+/)[0][0] + assignee.display_name.trim().split(/\s+/).slice(-1)[0][0]).toUpperCase() : assignee.display_name.slice(0, 2).toUpperCase()) : "U"}
                            </AvatarFallback>
                          )}
                        </Avatar>
                      )}
                      {assignee?.is_active === false && (
                        <span className="shrink-0 rounded border border-rose-500/40 bg-rose-500/10 px-1 text-[9px] font-semibold normal-case tracking-wide text-rose-300">Deactivated</span>
                      )}
                      <span className="absolute -bottom-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-emerald-500 ring-1 ring-border" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-64 p-4 bg-card border border-border shadow-2xl rounded-xl space-y-3 z-50 text-slate-100">
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="text-[10px] normal-case font-semibold text-slate-400 normal-case">Assignee</div>
                          <div className="text-sm font-semibold text-slate-100">
                            {assignee?.display_name || "Unassigned"}
                          </div>
                          {assignee?.is_active === false && (
                            <div className="mt-1"><span className="shrink-0 rounded border border-rose-500/40 bg-rose-500/10 px-1 text-[9px] font-semibold normal-case tracking-wide text-rose-300">Deactivated</span></div>
                          )}
                        </div>
                        <Avatar className="h-8 w-8 border border-slate-700 bg-slate-800 text-slate-100 text-xs font-semibold shrink-0">
                          {assignee?.avatar_url ? (
                            <AvatarImage src={assignee.avatar_url} />
                          ) : (
                            <AvatarFallback className="text-xs font-semibold text-slate-200 bg-slate-700">
                              {assignee ? (assignee.display_name.trim().split(/\s+/).length >= 2 ? (assignee.display_name.trim().split(/\s+/)[0][0] + assignee.display_name.trim().split(/\s+/).slice(-1)[0][0]).toUpperCase() : assignee.display_name.slice(0, 2).toUpperCase()) : "U"}
                            </AvatarFallback>
                          )}
                        </Avatar>
                      </div>

                      {creator && (
                        <div className="pt-2 border-t border-slate-800 flex items-start justify-between">
                          <div>
                            <div className="text-[10px] normal-case font-semibold text-amber-400 normal-case flex items-center gap-1">
                              <UserCheck className="h-3 w-3" /> Assigned By
                            </div>
                            <div className="text-xs font-semibold text-slate-200">
                              {creator.display_name}
                            </div>
                          </div>
                          <Avatar className="h-7 w-7 border border-amber-500/40 bg-amber-500/10 text-amber-300 text-xs font-semibold shrink-0">
                            {creator.avatar_url ? (
                              <AvatarImage src={creator.avatar_url} />
                            ) : (
                              <AvatarFallback className="text-[10px] font-semibold text-amber-300 bg-amber-950/60">
                                {(creator.display_name.trim().split(/\s+/).length >= 2 ? (creator.display_name.trim().split(/\s+/)[0][0] + creator.display_name.trim().split(/\s+/).slice(-1)[0][0]).toUpperCase() : creator.display_name.slice(0, 2).toUpperCase())}
                              </AvatarFallback>
                            )}
                          </Avatar>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5 text-xs text-slate-300 pt-1">
                      {assignee?.email && (
                        <div className="flex items-center gap-2 text-slate-400">
                          <Mail className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{assignee.email}</span>
                        </div>
                      )}
                      <div className="flex items-center gap-2 text-slate-400 font-mono text-[11px]">
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        <span>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} local time</span>
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
  );

  const statusControl = (
    <>
                {(row || !hideStatusBadge) && (
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        onClick={(e) => e.stopPropagation()}
                        className={cn("cursor-pointer transition-transform active:scale-95 shrink-0", row && "grid h-6 w-6 place-items-center rounded hover:bg-accent text-muted-foreground")}
                        title={row ? `${task.status}. Click to change task status` : "Click to change task status"}
                        aria-label={row ? `Change status: ${task.status}` : undefined}
                      >
                        {row ? <StatusGlyph status={task.status} className="h-3.5 w-3.5" /> : <StatusBadge status={task.status} timerRunning={!!task.started_at} />}
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-48 p-1.5 bg-secondary border border-border shadow-2xl rounded-xl space-y-1 z-50 text-xs">
                      <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 normal-case">
                        Task Status
                      </div>
                      {[
                        { s: "To Do", label: "To Do" },
                        { s: "In Progress", label: "In Progress" },
                        { s: "In Review", label: "In Review" },
                        { s: "Blocked", label: "Blocked" },
                        { s: "On Hold", label: "On Hold" },
                        { s: "Completed", label: "Completed" },
                      ].map(({ s, label }) => (
                        <button
                          key={s}
                          type="button"
                          disabled={task.status === "In Review" ? s !== "In Review" : s === "In Review" && task.status !== "In Progress"}
                          title={
                            task.status === "In Review" && s !== "In Review"
                              ? "Use Approve or Request changes"
                              : s === "In Review" && task.status !== "In Progress"
                                ? "Start the task first, then send it for review"
                                : undefined
                          }
                          onClick={async (e) => {
                            e.stopPropagation();
                            if (!userId) return;
                            // If "Completed" is clicked, open the Log Hours modal instead of directly setting status
                            if (s === "Completed") {
                              openCompleteModal();
                              return;
                            }
                            await setStatus(s as TaskStatus);
                          }}
                          className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs font-medium hover:bg-accent text-slate-200 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <span className="flex items-center gap-2">
                            <StatusBadge status={s as TaskStatus} />
                          </span>
                          {task.status === s && <Check className="h-3.5 w-3.5 text-slate-200 shrink-0" />}
                        </button>
                      ))}
                    </PopoverContent>
                  </Popover>
                )}
    </>
  );

  const priorityControl = (
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      onClick={(e) => e.stopPropagation()}
                      className={cn("cursor-pointer transition-colors hover:bg-accent", row ? "grid h-6 w-6 shrink-0 place-items-center rounded" : "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border border-border text-muted-foreground")}
                      title={`Priority: ${task.priority}`}
                    >
                      <PriorityBars priority={task.priority} className="h-3.5 w-3.5" />
                      <span className={row ? "sr-only" : undefined}>{task.priority}</span>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-56 p-2 bg-secondary border border-border shadow-2xl rounded-xl space-y-1 z-50">
                    <div className="px-2 py-1 text-[11px] font-semibold text-slate-400 normal-case">
                      Priority
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        tasksService.setPriority(task, "High", userId);
                        toast.success("Priority set to High");
                        onChanged();
                      }}
                      className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs font-medium hover:bg-accent text-slate-200 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Flag className="h-3.5 w-3.5 text-amber-400 fill-amber-400/20" /> High
                      </span>
                      {task.priority === "High" && <Check className="h-3.5 w-3.5 text-slate-200" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        tasksService.setPriority(task, "Medium", userId);
                        toast.success("Priority set to Normal");
                        onChanged();
                      }}
                      className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs font-medium hover:bg-accent text-slate-200 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Flag className="h-3.5 w-3.5 text-blue-400 fill-blue-400/20" /> Normal
                      </span>
                      {task.priority === "Medium" && <Check className="h-3.5 w-3.5 text-slate-200" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        tasksService.setPriority(task, "Low", userId);
                        toast.success("Priority set to Low");
                        onChanged();
                      }}
                      className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs font-medium hover:bg-accent text-slate-200 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Flag className="h-3.5 w-3.5 text-slate-400" /> Low
                      </span>
                      {task.priority === "Low" && <Check className="h-3.5 w-3.5 text-slate-200" />}
                    </button>
                  </PopoverContent>
                </Popover>
  );

  const carryControl = (
    <>
                {canCarryWithTimer && (
                  <button
                    type="button"
                    disabled={carryBusy}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCarryWithTimer();
                    }}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 h-6 px-2.5 rounded-md whitespace-nowrap leading-none bg-transparent border border-slate-600 text-slate-300 hover:bg-accent hover:text-slate-100 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {carryBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <CalendarClock className="h-3 w-3" />}
                    Carry to tomorrow
                  </button>
                )}
    </>
  );

  const datePicker = <ClickUpDatePickerPopover task={task} userId={userId} overdue={overdue} onChanged={onChanged} row={row} />;

  const extras = (
    <>
        {/* In Review: one aligned panel (submitted / waiting / logged / timer gap / reviewers) */}
        {task.status === "In Review" && (
          <div onClick={(e) => e.stopPropagation()}>
            <ReviewPanel task={task} profiles={profiles}>
              <ReviewActions
                task={task}
                userId={userId}
                isManager={canManage}
                onChanged={onChanged}
                profiles={profiles}
                className="h-6 px-2 text-[11px]"
              />
            </ReviewPanel>
          </div>
        )}
        {/* In Progress: the "Send for review" action for the assignee / a manager */}
        {task.status === "In Progress" && (task.assigned_to === userId || canManage) && (
          <div className="flex flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
            <ReviewActions
              task={task}
              userId={userId}
              isManager={canManage}
              onChanged={onChanged}
              profiles={profiles}
              className="h-7 px-2.5 text-xs"
            />
          </div>
        )}
        {/* Inline Expandable Completion Panel (matching screenshot design) */}
        {completeModalOpen && (
          <div
            className="mt-2.5 p-3 rounded-xl bg-card border border-slate-500/40 shadow-none flex flex-col gap-2.5 animate-in fade-in slide-in-from-top-1 duration-150 cursor-default"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header row with title, cancel and Save button */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <span className="text-xs font-semibold text-slate-100 truncate">Log Hours & Complete</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setCompleteModalOpen(false)}
                  className="h-6 w-6 grid place-items-center text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded cursor-pointer transition-colors"
                  title="Cancel"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                <Button
                  size="sm"
                  disabled={inlineBusy}
                  onClick={handleInlineSubmit}
                  className="h-7 px-3 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white gap-1 rounded-lg shadow-none cursor-pointer"
                >
                  {inlineBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                  <span>Save ↵</span>
                </Button>
              </div>
            </div>

            {/* Worked Hours & Completion Note Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                  <span>Worked Hours</span>
                  {planned > 0 && <span className="text-[10px] text-slate-500 font-mono">Plan: {planned}h</span>}
                </div>
                <Input
                  type="text"
                  placeholder="e.g. 1.5, 45m"
                  className="h-8 text-xs font-semibold text-emerald-400 bg-background border-border focus-visible:ring-1 focus-visible:ring-emerald-500/50 placeholder:text-slate-600"
                  value={inlineHours}
                  onChange={(e) => setInlineHours(e.target.value)}
                  disabled={inlineBusy}
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !inlineBusy) {
                      handleInlineSubmit();
                    }
                  }}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-400 block">
                  Note <span className="font-normal text-slate-500 text-[10px]">(optional)</span>
                </label>
                <Input
                  type="text"
                  placeholder="What did you finish?"
                  className="h-8 text-xs bg-background border-border text-slate-200 placeholder:text-slate-600 focus-visible:ring-1 focus-visible:ring-slate-500/50"
                  value={inlineNote}
                  onChange={(e) => setInlineNote(e.target.value)}
                  disabled={inlineBusy}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !inlineBusy) {
                      handleInlineSubmit();
                    }
                  }}
                />
              </div>
            </div>
          </div>
        )}
    </>
  );

  const openDetail = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, input, a, [role="button"], [role="menuitem"], label, [data-radix-popper-content-wrapper]')) {
      return;
    }
    setDetailModalOpen(true);
  };

  const selectBox = onSelectToggle && (
    <div
      className={cn(
        "shrink-0 transition-opacity duration-150 cursor-pointer select-none",
        selected ? "opacity-100" : "opacity-100 md:opacity-0 md:group-hover:opacity-100"
      )}
      onClick={(e) => {
        e.stopPropagation();
        onSelectToggle();
      }}
    >
      <div
        className={cn(
          "h-4 w-4 rounded-md flex items-center justify-center transition-all",
          selected ? "bg-primary border border-ring text-primary-foreground" : "border border-input hover:border-ring hover:bg-accent"
        )}
        title={selected ? "Deselect task" : "Select task"}
      >
        {selected && <Check className="h-3 w-3 text-primary-foreground stroke-[3]" />}
      </div>
    </div>
  );

  return (
    <>
      {row ? (
        <div
          className={cn(
            "group relative cursor-pointer transition-colors hover:bg-raised",
            selected && "bg-raised",
            task.status === "In Review" && "shadow-[inset_2px_0_0_var(--review)]",
            needsSplit && "bg-amber-500/[0.06]"
          )}
          onClick={openDetail}
        >
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-h-11 px-3 py-1.5 sm:flex-nowrap md:px-4">
            {selectBox}
            {priorityControl}
            {task.task_code && (
              <span className="hidden w-[4.75rem] shrink-0 truncate text-xs tabular-nums text-muted-foreground lg:block">{task.task_code}</span>
            )}
            {statusControl}
            <button
              type="button"
              onClick={() => setDetailModalOpen(true)}
              title={task.task_name}
              className="min-w-0 flex-1 text-left text-[13px] md:text-sm font-medium leading-snug text-foreground line-clamp-2 break-words cursor-pointer"
            >
              {task.task_name}
            </button>
            <div className="relative flex w-full shrink-0 flex-wrap items-center justify-end gap-2 sm:w-auto sm:flex-nowrap">
              {quickActions}
              <CompletionBadges task={task} />
              {carryControl}
              <div className="hidden 2xl:flex min-w-0">
                <TaskHoursBadges task={task} className="whitespace-nowrap" onToggleTimer={handleStartOrResumeWithCheck} />
              </div>
              {!compact && (task.project_name || task.client) && (
                <span className="hidden md:inline-block max-w-[10rem] truncate rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground" title={[task.client, task.project_name].filter(Boolean).join(" · ")}>
                  {task.project_name || task.client}
                </span>
              )}
              {avatarControl}
              <div className="flex shrink-0 justify-end sm:w-[6.5rem]">{datePicker}</div>
            </div>
          </div>
          {(task.status === "In Review" || task.status === "In Progress" || completeModalOpen) && (
            <div className="px-3 pb-2 empty:hidden md:px-4 sm:pl-11 space-y-2">{extras}</div>
          )}
        </div>
      ) : (
      <Card
        className={cn(
          "group relative p-3 bg-card hover:bg-raised border border-border hover:border-input rounded-xl transition-all flex flex-col gap-2.5 items-stretch cursor-pointer shadow-none",
          overdue && "border-priority-high/40 bg-priority-high/[0.02]",
          // a thin lavender edge marks cards that are waiting on reviewers, in the board and the list
          task.status === "In Review" && "border-review/30 border-l-2 border-l-review/60",
          needsSplit && "border-amber-500/80 bg-amber-500/[0.06] ring-1 ring-amber-500/40 shadow-[0_0_12px_rgba(245,158,11,0.15)]"
        )}
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.closest('button, input, a, [role="button"], [role="menuitem"], label, [data-radix-popper-content-wrapper]')) {
            return;
          }
          setDetailModalOpen(true);
        }}
      >
        {quickActions}
        <div className="flex gap-2.5 items-start">
          {onSelectToggle && (
            <div
              className={cn(
                "pt-0.5 shrink-0 transition-opacity duration-150 cursor-pointer select-none",
                selected ? "opacity-100" : "opacity-100 md:opacity-0 md:group-hover:opacity-100"
              )}
              onClick={(e) => {
                e.stopPropagation();
                onSelectToggle();
              }}
            >
              <div
                className={cn(
                  "h-4 w-4 rounded-md flex items-center justify-center transition-all cursor-pointer",
                  selected
                    ? "bg-primary border border-ring text-primary-foreground shadow-none shadow-none scale-105"
                    : "border border-input bg-card hover:border-ring hover:bg-accent"
                )}
                title={selected ? "Deselect task" : "Select task"}
              >
                {selected && <Check className="h-3 w-3 text-primary-foreground stroke-[3]" />}
              </div>
            </div>
          )}
          
          {/* Main Content Area */}
          <div className="min-w-0 flex-1">
            {/* Header Row: Title */}
            <div className="flex items-start justify-between gap-2 pr-[7.5rem] md:pr-0">
              <div className="min-w-0 flex-1 cursor-pointer" onClick={() => setDetailModalOpen(true)}>
                <div className="flex items-start gap-1.5">
                  <div className="min-w-0 flex-1">
                    <div
                      // Native tooltip with the full title, only when the 2-line clamp is truncating it
                      onMouseEnter={(e) => {
                        const el = e.currentTarget;
                        el.title = el.scrollHeight > el.clientHeight + 1 ? task.task_name : "";
                      }}
                      className="font-medium text-foreground leading-snug text-[13px] md:text-sm line-clamp-3 break-words"
                    >
                      {task.task_name}
                    </div>

                    {!compact && (task.client || task.project_name) && (
                      <div className="mt-0.5 text-[11px] text-slate-400 truncate">
                        {task.client}{task.client && task.project_name ? " · " : ""}{task.project_name}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Description lines indicator (ClickUp style ≡) with Rich Popover Preview on Hover & Click */}
            {task.remarks && (
              <div
                className="inline-block"
                onMouseEnter={handleDescEnter}
                onMouseLeave={handleDescLeave}
              >
                <Popover open={descOpen} onOpenChange={setDescOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDescOpen((prev) => !prev);
                      }}
                      className={cn(
                        "mt-1 flex items-center gap-1.5 text-[11px] select-none group/desc cursor-pointer py-0.5 px-1 rounded transition-colors",
                        descOpen ? "bg-accent text-foreground" : "text-slate-400 hover:text-slate-200"
                      )}
                    >
                      <span className="font-semibold tracking-tighter text-slate-400 group-hover/desc:text-foreground">≡</span>
                      <span className="text-[10px] text-slate-400/80 line-clamp-1 group-hover/desc:text-slate-200 transition-colors max-w-[200px]">
                        {task.remarks.slice(0, 45)}{task.remarks.length > 45 ? "..." : ""}
                      </span>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    side="bottom"
                    sideOffset={6}
                    onMouseEnter={handleDescEnter}
                    onMouseLeave={handleDescLeave}
                    onClick={(e) => e.stopPropagation()}
                    className="w-96 max-w-[90vw] p-3.5 bg-card border border-border shadow-2xl rounded-xl text-slate-100 text-xs space-y-3 z-50"
                  >
                    <div className="font-semibold text-slate-200 flex items-center justify-between border-b border-slate-800 pb-2">
                      <span className="flex items-center gap-1.5 text-slate-300 font-semibold text-xs">
                        <FileText className="h-3.5 w-3.5 text-foreground" /> Description
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setDescOpen(false);
                          setDetailModalOpen(true);
                        }}
                        className="text-[11px] text-foreground hover:text-blue-400 hover:underline font-medium cursor-pointer"
                      >
                        Full Details ↗
                      </button>
                    </div>
                    <div className="p-3 rounded-lg bg-secondary border border-border text-slate-200 whitespace-pre-wrap leading-relaxed max-h-72 overflow-y-auto font-sans text-xs select-text tracking-normal">
                      {task.remarks}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            )}

            {/* Bottom Metadata Row (User Profile Popover, Due Date Tooltip, Priority Flag Popover) */}
            <div className="mt-2 flex items-center justify-between gap-1.5 flex-wrap pt-1.5 border-t border-slate-800/60">
              <div className="flex items-center gap-1.5 flex-wrap">
                {avatarControl}
                {statusControl}
                {!hideStatusBadge && <CompletionBadges task={task} />}
                {datePicker}
                {priorityControl}
                {carryControl}
              </div>

              <div className="flex items-center gap-1 ml-auto min-w-0 max-w-full">
                <TaskHoursBadges task={task} className="whitespace-nowrap" onToggleTimer={handleStartOrResumeWithCheck} />
              </div>
            </div>
          </div>
        </div>
        {extras}
      </Card>
      )}

      <BlockerDialog
        open={blockOpen}
        onOpenChange={setBlockOpen}
        taskCode={task.task_code}
        onConfirm={(reason) => {
          setBlockOpen(false);
          setStatus("Blocked", { blocker_reason: reason });
        }}
      />

      <TaskHistorySheet
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        task={task}
        profiles={profiles}
        userId={userId}
        canModerate={canManage}
      />

      <TaskFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        initial={task}
        userId={userId}
        onSaved={onChanged}
      />

      <TaskFormDialog
        open={duplicateOpen}
        onOpenChange={setDuplicateOpen}
        initial={{
          ...task,
          id: undefined,
          task_code: undefined,
          task_name: `${task.task_name} (Copy)`,
          status: "To Do",
          actual_hours: 0,
          system_hours: 0,
          started_at: null,
          done: false,
          completed_at: null,
          start_date: getDefaultStartDate(),
          due_date: getDefaultStartDate(),
          planned_hours: task.planned_hours !== undefined && task.planned_hours !== null ? task.planned_hours : 4,
        }}
        userId={userId}
        onSaved={onChanged}
      />

      <OnHoldDialog
        open={onHoldOpen}
        onOpenChange={setOnHoldOpen}
        taskCode={task.task_code}
        taskTitle={task.task_name}
        onConfirm={async (reason) => {
          await setStatus("On Hold", { hold_reason: reason });
        }}
      />

      <ImagePreviewModal
        open={previewModalOpen}
        onOpenChange={setPreviewModalOpen}
        url={previewUrl}
        fileName={previewFileName}
      />

      <ActiveTaskConflictModal
        open={conflictModalOpen}
        onOpenChange={setConflictModalOpen}
        activeTask={existingActiveTask}
        newTask={task}
        onConfirm={handleConfirmSwitch}
        isSubmitting={switchBusy}
      />

      <TaskDetailModal
        open={detailModalOpen}
        onOpenChange={setDetailModalOpen}
        task={task}
        assignedProfile={assignee}
        profiles={profiles}
        onEditTask={() => {
          setDetailModalOpen(false);
          setTimeout(() => setFormOpen(true), 150);
        }}
        onTaskUpdated={onChanged}
      />
    </>
  );
}

function ClickUpDatePickerPopover({
  task,
  userId,
  overdue,
  onChanged,
  row = false,
}: {
  task: Task;
  userId: string;
  overdue: boolean;
  onChanged: () => void;
  row?: boolean;
}) {
  const initialDate = parseLocalYYYYMMDD(task.due_date) || new Date();
  const [viewDate, setViewDate] = useState<Date>(initialDate);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth(); // 0-11
  const monthName = viewDate.toLocaleString("default", { month: "long" });

  const firstDayOfWeek = new Date(year, month, 1).getDay(); // 0 = Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const today = new Date();
  const isCurrentMonthToday =
    today.getFullYear() === year && today.getMonth() === month;
  const todayDay = today.getDate();

  const selectedDate = parseLocalYYYYMMDD(task.due_date);
  const isSelectedMonth =
    selectedDate &&
    selectedDate.getFullYear() === year &&
    selectedDate.getMonth() === month;
  const selectedDay = selectedDate ? selectedDate.getDate() : null;

  const handlePrevMonth = () => {
    setViewDate(new Date(year, month - 1, 1));
  };
  const handleNextMonth = () => {
    setViewDate(new Date(year, month + 1, 1));
  };
  const handleJumpToday = () => {
    setViewDate(new Date());
  };

  const setDueDate = async (dateObj: Date | null, label: string) => {
    const iso = dateObj ? toLocalISO(dateObj) : null;
    await tasksService.update(task, { due_date: iso }, userId);
    toast.success(dateObj ? `Due date set to ${label}` : "Due date cleared");
    onChanged();
  };

  const getPresetDate = (type: string) => {
    const d = new Date();
    if (type === "later") {
      return { date: d, label: "Today" };
    } else if (type === "tomorrow") {
      d.setDate(d.getDate() + 1);
      return { date: d, label: "Tomorrow" };
    } else if (type === "weekend") {
      const day = d.getDay();
      const diff = (6 - day + 7) % 7 || 7;
      d.setDate(d.getDate() + diff);
      return { date: d, label: "This weekend" };
    } else if (type === "nextweek") {
      const day = d.getDay();
      const diff = (1 - day + 7) % 7 || 7;
      d.setDate(d.getDate() + diff);
      return { date: d, label: "Next week" };
    } else if (type === "nextweekend") {
      const day = d.getDay();
      const diff = ((6 - day + 7) % 7 || 7) + 7;
      d.setDate(d.getDate() + diff);
      return { date: d, label: "Next weekend" };
    } else if (type === "2weeks") {
      d.setDate(d.getDate() + 14);
      return { date: d, label: "2 weeks" };
    } else if (type === "4weeks") {
      d.setDate(d.getDate() + 28);
      return { date: d, label: "4 weeks" };
    }
    return { date: d, label: "" };
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "inline-flex items-center gap-1 whitespace-nowrap rounded-md text-xs tabular-nums transition-colors cursor-pointer",
            row ? "px-1 py-0.5 hover:bg-accent" : "px-2 py-0.5 rounded-full border",
            overdue ? "text-rose-400 border-rose-500/30" : "text-muted-foreground border-border"
          )}
        >
          {!row && <Clock className="h-3 w-3" />}
          <span>{task.due_date ? formatDate(task.due_date) : row ? "No date" : "Due Date"}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        collisionPadding={16}
        avoidCollisions={true}
        className="w-[450px] p-3 bg-card border border-border shadow-2xl rounded-xl z-50 text-slate-100 space-y-2.5 max-h-[85vh] overflow-y-auto"
      >
        {/* Top Header Bar Inputs (Image 1) */}
        <div className="flex items-center gap-2 text-xs">
          <div className="flex-1 relative">
            <Input
              placeholder="Start date"
              className="h-7.5 text-xs pl-7 bg-accent border-border text-slate-200 placeholder:text-slate-500 rounded-lg focus:border-slate-500"
            />
            <Clock className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-accent border border-ring/50 text-xs font-semibold text-foreground shadow-none">
            <Clock className="h-3.5 w-3.5 text-foreground" />
            <span>{task.due_date ? formatDate(task.due_date) : "Due date"}</span>
            {task.due_date && (
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  await setDueDate(null, "");
                }}
                className="ml-1 text-slate-400 hover:text-slate-100 p-0.5 rounded-full hover:bg-slate-700/50"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Split 2-Pane Presets & Calendar Body (Image 1) */}
        <div className="grid grid-cols-12 divide-x divide-border text-xs pt-0.5">
          {/* Left Pane Presets */}
          <div className="col-span-5 pr-2.5 space-y-0.5">
            {[
              { id: "tomorrow", label: "Tomorrow", hint: "Thu" },
              { id: "weekend", label: "This weekend", hint: "Sat" },
              { id: "nextweek", label: "Next week", hint: "Mon" },
              { id: "nextweekend", label: "Next weekend", hint: "19 Sep" },
              { id: "2weeks", label: "2 weeks", hint: "23 Sep" },
              { id: "4weeks", label: "4 weeks", hint: "7 Oct" },
            ].map((pr) => {
              const { date, label } = getPresetDate(pr.id);
              return (
                <button
                  key={pr.id}
                  type="button"
                  onClick={() => setDueDate(date, label)}
                  className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-accent hover:text-foreground text-slate-300 text-left transition-all cursor-pointer text-xs group/preset"
                >
                  <span className="font-medium group-hover/preset:translate-x-0.5 transition-transform">{pr.label}</span>
                  <span className="text-[11px] text-slate-500 font-mono group-hover/preset:text-foreground/80">
                    {pr.hint}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right Pane Month Calendar (Image 1) */}
          <div className="col-span-7 pl-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-200">
              <span>
                {monthName} {year}
              </span>
              <div className="flex items-center gap-1 text-[11px] font-mono text-slate-400">
                <button
                  type="button"
                  onClick={handleJumpToday}
                  className="hover:text-slate-100 cursor-pointer font-medium px-1"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="p-1 hover:text-slate-100"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="p-1 hover:text-slate-100"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-semibold text-slate-400">
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((day) => (
                <div key={day} className="py-0.5">
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
              {Array.from({ length: firstDayOfWeek }).map((_, i) => (
                <div key={`empty-${i}`} className="h-6.5 w-6.5" />
              ))}

              {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
                const isTodayDate = isCurrentMonthToday && d === todayDay;
                const isSelected = isSelectedMonth && d === selectedDay;

                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      const target = new Date(year, month, d);
                      setDueDate(target, `${monthName.slice(0, 3)} ${d}`);
                    }}
                    className={cn(
                      "h-6.5 w-6.5 rounded-full flex items-center justify-center font-medium transition-all mx-auto cursor-pointer text-xs",
                      isSelected
                        ? "bg-primary text-primary-foreground font-semibold shadow-none shadow-none rounded-lg scale-105"
                        : isTodayDate
                        ? "bg-rose-500/90 text-white font-semibold rounded-full shadow-none hover:bg-rose-500"
                        : "hover:bg-accent hover:text-slate-100 text-slate-300"
                    )}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
