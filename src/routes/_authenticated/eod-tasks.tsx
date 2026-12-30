import { OperonLoader } from "@/components/brand/OperonLoader";
import { OperonSpinner } from "@/components/brand/OperonLoader";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PriorityBars } from "@/components/PriorityBadge";
import { StatusDot } from "@/components/StatusDot";
import { StatusGlyph } from "@/components/StatusGlyph";
import { toast } from "sonner";
import { useRealtimeTasks } from "@/hooks/use-realtime-tasks";
import { useAuth } from "@/hooks/use-auth";
import { Check, ChevronRight, Info, ShieldCheck } from "lucide-react";
import { taskEodService, type EodTaskRow, type EodProgressStatus } from "@/services/task-eod";
import { todayISO } from "@/lib/format";
import type { TaskPriority, TaskStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/eod-tasks")({
  component: EodTasksPage,
});

interface DraftState {
  progress_status: EodProgressStatus;
  actual_hours: string;
  note: string;
  busy: boolean;
}

function defaultDraft(row: EodTaskRow): DraftState {
  const s = row.submission;
  return {
    progress_status: (s?.progress_status as EodProgressStatus) ?? deriveStatus(row.status),
    actual_hours: s ? String(Number(s.actual_hours)) : "",
    note: s?.note ?? "",
    busy: false,
  };
}

function deriveStatus(s: string): EodProgressStatus {
  if (s === "Completed") return "done";
  if (s === "Blocked") return "blocked";
  return "in_progress";
}

const PROGRESS_OPTIONS: { value: EodProgressStatus; label: string; glyph: TaskStatus }[] = [
  { value: "done", label: "Done", glyph: "Completed" },
  { value: "in_progress", label: "In progress", glyph: "In Progress" },
  { value: "blocked", label: "Blocked", glyph: "Blocked" },
];

const STAT_PILL = "inline-flex h-7 items-center gap-1 rounded-full border border-border bg-card px-2.5 tabular-nums text-muted-foreground";
const EMPTY_BOX = "rounded-lg border border-border bg-card px-4 py-10 text-center text-[13px] text-muted-foreground";
/** Display only: hides float noise such as 28.299999 */
const fmtHours = (h: number) => Math.round(h * 100) / 100;

function EodTasksPage() {
  const { user } = useAuth();
  const [rows, setRows] = useState<EodTaskRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, DraftState>>({});
  const [loading, setLoading] = useState(true);

  const reload = async () => {
    setLoading(true);
    try {
      const list = await taskEodService.myTasksToday();
      setRows(list);
      setDrafts((prev) => {
        const next: Record<string, DraftState> = {};
        for (const r of list) {
          next[r.task_id] = prev[r.task_id] && !prev[r.task_id].busy ? prev[r.task_id] : defaultDraft(r);
        }
        return next;
      });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, []);
  // This page lists only my own tasks, so only changes to tasks assigned to me matter.
  useRealtimeTasks(reload, "eod-tasks-rt", user?.id ? { kind: "assignee", userId: user.id } : { kind: "all" });

  const submittedCount = useMemo(() => rows.filter((r) => r.submission).length, [rows]);

  const totalPlanned = useMemo(() => rows.reduce((s, r) => s + Number(r.planned_hours ?? 0), 0), [rows]);
  const totalLoggedToday = useMemo(() => {
    return Object.values(drafts).reduce((s, d) => s + Number(d.actual_hours || "0"), 0);
  }, [drafts]);

  const updateDraft = (taskId: string, patch: Partial<DraftState>) => {
    setDrafts((prev) => ({ ...prev, [taskId]: { ...prev[taskId], ...patch } }));
  };

  const handleStatusChange = (row: EodTaskRow, newStatus: EodProgressStatus) => {
    const currentDraft = drafts[row.task_id];
    const planned = Number(row.planned_hours ?? 0);
    let newHours = currentDraft?.actual_hours || "";

    // Auto-fill planned hours if marking done and hours field is empty or 0
    if (newStatus === "done" && (!newHours || Number(newHours) === 0) && planned > 0) {
      newHours = String(planned);
      toast.info(`✨ Auto-filled ${planned}h from Planned Hours for ${row.task_code}. Click Save to confirm.`);
    }

    updateDraft(row.task_id, {
      progress_status: newStatus,
      actual_hours: newHours,
    });
  };

  const submit = async (row: EodTaskRow) => {
    const d = drafts[row.task_id];
    if (!d) return;
    const hours = Number(d.actual_hours || "0");
    if (Number.isNaN(hours) || hours < 0 || hours > 24) {
      toast.error("Hours must be between 0 and 24");
      return;
    }
    updateDraft(row.task_id, { busy: true });
    try {
      await taskEodService.submit(row.task_id, d.progress_status, hours, d.note.trim() || null);
      toast.success(`EOD saved · ${row.task_code}`);
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
      updateDraft(row.task_id, { busy: false });
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-3 md:px-4 py-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h1 className="text-[15px] font-medium text-foreground">Per-task end of day</h1>
          <p className="text-xs tabular-nums text-muted-foreground">
            {todayISO()} · {submittedCount}/{rows.length} submitted
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className={STAT_PILL}>
            Planned Today: <span className="font-medium text-foreground">{fmtHours(totalPlanned)}h</span>
          </span>
          <span className={STAT_PILL}>
            Logged Today: <span className="font-medium text-foreground">{fmtHours(totalLoggedToday)}h</span>
          </span>
        </div>
      </div>

      {/* Short how-to, closed by default */}
      <details className="group rounded-lg border border-border bg-card text-xs text-muted-foreground">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
          <Info className="h-3.5 w-3.5 shrink-0" />
          Quick EOD Reporting Guide
          <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-90" />
        </summary>
        <p className="px-3 pb-2.5 pl-[34px] leading-relaxed">
          For each task, click <span className="text-foreground">Done</span>, <span className="text-foreground">In progress</span>, or <span className="text-foreground">Blocked</span>. Clicking Done auto-fills your planned hours. Use the quick fill buttons to adjust hours, then click <span className="text-foreground">Submit EOD</span>.
        </p>
      </details>

      {loading && rows.length === 0 && <div className={EMPTY_BOX}><OperonLoader title="Loading your tasks" className="p-0" /></div>}

      {!loading && rows.length === 0 && (
        <div className={EMPTY_BOX}>No active tasks assigned to you today — nothing to submit.</div>
      )}

      <div className="space-y-3">
        {rows.map((row) => {
          const d = drafts[row.task_id];
          if (!d) return null;
          const submission = row.submission;
          const acknowledged = !!submission?.acknowledged_at;

          const draftHours = Number(d.actual_hours || "0");
          const subHours = submission ? Number(submission.actual_hours || "0") : 0;
          const draftNote = (d.note || "").trim();
          const subNote = submission ? (submission.note || "").trim() : "";

          const plannedHrs = Number(row.planned_hours ?? 0);
          const totalActualHrs = Number(row.total_actual_hours ?? 0);

          const hasChanges = !submission || 
            d.progress_status !== submission.progress_status ||
            draftHours !== subHours ||
            draftNote !== subNote;

          return (
            <section key={row.task_id} aria-label={row.task_name} className="rounded-lg border border-border bg-card">
              <div className="space-y-1.5 px-4 pt-3.5">
                <div className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="tabular-nums">{row.task_code}</span>
                  {submission && (
                    <span className="ml-auto inline-flex items-center gap-3">
                      {acknowledged && (
                        <span className="inline-flex items-center gap-1">
                          <ShieldCheck className="h-3.5 w-3.5 text-[var(--toast-success)]" /> Acknowledged
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1.5">
                        <StatusDot tone="success" /> Submitted
                      </span>
                    </span>
                  )}
                </div>
                <h2 className="break-words text-sm font-semibold leading-snug text-foreground">{row.task_name}</h2>
                <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <Meta label="Status">
                    <StatusGlyph status={row.status as TaskStatus} className="h-3 w-3" />
                    {row.status}
                  </Meta>
                  {row.priority && (
                    <Meta label="Priority">
                      <PriorityBars priority={row.priority as TaskPriority} className="h-3 w-3" />
                      {row.priority}
                    </Meta>
                  )}
                  {row.due_date && <Meta label="Due">{row.due_date}</Meta>}
                  <Meta label="Planned">{plannedHrs}h</Meta>
                  <Meta label="Logged">{totalActualHrs}h</Meta>
                </dl>
              </div>

              <div className="space-y-2.5 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <div role="group" aria-label="Progress" className="flex flex-wrap gap-1.5">
                    {PROGRESS_OPTIONS.map((opt) => {
                      const active = d.progress_status === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleStatusChange(row, opt.value)}
                          disabled={d.busy}
                          className={cn(
                            "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                            active
                              ? "border-ring bg-accent text-foreground"
                              : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
                          )}
                        >
                          <StatusGlyph status={opt.glyph} className={cn("h-3 w-3", !active && "text-muted-foreground")} /> {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <label className="text-xs text-muted-foreground" htmlFor={`hrs-${row.task_id}`}>
                      Today's Hours
                    </label>
                    <Input
                      id={`hrs-${row.task_id}`}
                      type="number"
                      inputMode="decimal"
                      step="0.25"
                      min="0"
                      max="24"
                      className="h-7 w-[72px] bg-background px-2 text-right text-xs font-medium tabular-nums md:text-xs"
                      value={d.actual_hours}
                      onChange={(e) => updateDraft(row.task_id, { actual_hours: e.target.value })}
                      disabled={d.busy}
                    />
                    {[0.5, 1, 2, plannedHrs].filter((v, i, arr) => v > 0 && arr.indexOf(v) === i).map((hrs) => (
                      <button
                        key={hrs}
                        type="button"
                        disabled={d.busy}
                        onClick={() => updateDraft(row.task_id, { actual_hours: String(hrs) })}
                        title={`Set today's hours to ${hrs}h`}
                        className="h-6 cursor-pointer rounded-full border border-border px-2 text-[11px] tabular-nums text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {hrs === plannedHrs ? `Planned (${hrs}h)` : `+${hrs}h`}
                      </button>
                    ))}
                  </div>
                </div>

                <Textarea
                  placeholder="Note for your manager (optional)…"
                  aria-label={`Note for ${row.task_code}`}
                  value={d.note}
                  onChange={(e) => updateDraft(row.task_id, { note: e.target.value })}
                  disabled={d.busy}
                  rows={2}
                  className="bg-background text-[13px] md:text-[13px]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-border px-4 py-2">
                {!hasChanges && submission && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Check className="h-3 w-3 text-[var(--toast-success)]" /> Saved for today
                  </span>
                )}
                <Button
                  size="sm"
                  onClick={() => submit(row)}
                  disabled={d.busy || (!hasChanges && !!submission)}
                  className="h-7"
                  variant={hasChanges ? "default" : "outline"}
                >
                  {d.busy ? <OperonSpinner className="h-3.5 w-3.5 mr-1" /> : null}
                  {submission ? (hasChanges ? "Save Changes" : "Saved") : "Submit EOD"}
                </Button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="inline-flex items-center gap-1.5">
      <dt>{label}</dt>
      <dd className="inline-flex items-center gap-1 tabular-nums text-foreground">{children}</dd>
    </div>
  );
}
