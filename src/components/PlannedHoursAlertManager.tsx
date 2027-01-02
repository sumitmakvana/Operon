/**
 * Planned-hours alert for the running task (renderless, mounted once in the authenticated layout).
 *
 * The server is the source of truth (tasks.planned_alert_at / auto_pause_at, see
 * planned-alert.server.ts); this component only
 *   - schedules a precise claim at the moment worked time reaches the plan,
 *   - presents the alert (chime + in-app toast + OS notification with Mark Done / Pause Now),
 *   - runs the chosen action through the normal task paths,
 *   - re-reads state on load, focus and realtime changes so reloads and other tabs stay in sync.
 */
import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { toastIcons } from "@/components/ui/toast-icons";
import { useAuth } from "@/hooks/use-auth";
import { useRealtimeTasks } from "@/hooks/use-realtime-tasks";
import {
  isNotifDesktopEnabled,
  isNotifSoundEnabled,
  playSonarPing,
} from "@/hooks/use-browser-notifications";
import { supabase } from "@/integrations/supabase/client";
import { tasksService } from "@/services/tasks";
import { taskEodService } from "@/services/task-eod";
import {
  claimPlannedAlertFn,
  getRunningTaskAlertFn,
  type RunningTaskAlertInfo,
} from "@/services/planned-alert.functions";
import type { Task } from "@/lib/types";

const MAX_TIMEOUT_MS = 2_147_000_000;
const SEEN_KEY = "operon_planned_alert_seen";

type AlertAction = "mark-done" | "pause-now" | "extend";

/** "Extend" snooze: adds this much to the plan and re-arms the alert. */
const EXTEND_HOURS = 0.5;
const EXTEND_LABEL = "30m";

const fmtHours = (h: number) => `${Number(h.toFixed(2))}h`;
const toastId = (taskId: string) => `planned-alert-${taskId}`;
const notifTag = (taskId: string) => `operon-planned-alert-${taskId}`;

async function closeOsNotification(taskId: string) {
  try {
    if (!("serviceWorker" in navigator)) return;
    const reg = await navigator.serviceWorker.getRegistration();
    const list = (await reg?.getNotifications({ tag: notifTag(taskId) })) ?? [];
    list.forEach((n) => n.close());
  } catch {
    /* best effort */
  }
}

async function showOsNotification(info: RunningTaskAlertInfo, body: string) {
  if (
    !isNotifDesktopEnabled() ||
    !("Notification" in window) ||
    Notification.permission !== "granted"
  )
    return;
  const options: NotificationOptions & { actions?: { action: string; title: string }[] } = {
    body,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: notifTag(info.id), // same tag => one notification even with several tabs open
    requireInteraction: true,
    data: { kind: "planned-alert", taskId: info.id, url: `/tasks?taskId=${info.id}` },
    // Chrome on Windows/macOS shows at most 2 buttons (Notification.maxActions). With room for three
    // all are shown; with two, Pause Now is dropped, because an unanswered alert auto-pauses anyway.
    actions: [
      { action: "mark-done", title: "Mark Done" },
      { action: "extend", title: `Extend +${EXTEND_LABEL}` },
      { action: "pause-now", title: "Pause Now" },
    ].slice(
      0,
      Math.max(2, Number((Notification as unknown as { maxActions?: number }).maxActions ?? 2)),
    ),
  };
  try {
    const reg = await navigator.serviceWorker?.ready.catch(() => null);
    if (reg && "showNotification" in reg) {
      await reg.showNotification("Operon • Planned hours complete", options);
      return;
    }
    // No service worker (or no action support): plain notification, click opens the task.
    const n = new Notification("Operon • Planned hours complete", {
      ...options,
      actions: undefined,
    } as NotificationOptions);
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch (e) {
    console.warn("Planned-hours notification failed:", e);
  }
}

export function PlannedHoursAlertManager() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const infoRef = useRef<RunningTaskAlertInfo | null>(null);
  const skewRef = useRef(0); // server clock minus client clock, ms
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const busyRef = useRef(false);
  const dirtyRef = useRef(false);
  const shownKeyRef = useRef<string | null>(null);
  const refreshRef = useRef<() => Promise<void>>(async () => {});

  const clearTimers = () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  };
  const later = (fn: () => void, ms: number) => {
    timersRef.current.push(setTimeout(fn, Math.min(Math.max(0, ms), MAX_TIMEOUT_MS)));
  };
  const serverNow = () => Date.now() + skewRef.current;

  const dismissAlert = useCallback((taskId: string) => {
    toast.dismiss(toastId(taskId));
    void closeOsNotification(taskId);
    shownKeyRef.current = null;
  }, []);

  /** Run Mark Done / Pause Now against the task's current server state (stale clicks are harmless). */
  const runAction = useCallback(
    async (action: AlertAction, taskId: string) => {
      if (!userId) return;
      try {
        const { data: task } = await supabase
          .from("tasks")
          .select("*")
          .eq("id", taskId)
          .maybeSingle();
        if (!task) {
          toast.error("This task no longer exists.");
          return;
        }
        const t = task as Task;
        if (t.assigned_to !== userId) {
          toast.info("This task is no longer assigned to you.");
          return;
        }
        if (action === "pause-now") {
          if (!t.started_at) {
            toast.info("The timer is already paused.");
          } else {
            await tasksService.pauseTimer(t, userId);
            toast.success("Timer paused");
          }
          return;
        }
        if (action === "extend") {
          if (!t.started_at || t.status !== "In Progress") {
            toast.info("The timer is already paused. Resume it to keep working.");
            return;
          }
          // Extend from whatever is larger: the plan or the time already worked, so a late click
          // never lands below the worked time and re-alerts at once. Changing planned_hours
          // clears the pending alert (DB trigger); the next alert fires when the new plan is reached.
          const elapsed = Math.min(8, (Date.now() - Date.parse(t.started_at)) / 3_600_000);
          const worked = Number(t.system_hours ?? 0) + Math.max(0, elapsed);
          const base = Math.max(Number(t.planned_hours ?? 0), worked);
          const next = Math.round((base + EXTEND_HOURS) * 100) / 100;
          await tasksService.update(t, { planned_hours: next }, userId);
          toast.success(`Planned time extended to ${fmtHours(next)}`);
          return;
        }
        // mark-done
        if (t.status === "Completed") {
          toast.info("This task is already completed.");
          return;
        }
        if (t.status === "In Review") {
          toast.info("This task is in review. The reviewer completes it by approving.");
          return;
        }
        const updated = await tasksService.setStatus(t, "Completed", userId);
        // Same as the card's inline "Mark complete": log the tracked time unless hours were already logged.
        const hrs = Math.round(Number(updated.system_hours ?? 0) * 100) / 100;
        if (hrs > 0 && Number(t.actual_hours ?? 0) === 0) {
          await taskEodService.submit(t.id, "done", hrs, null, true).catch(() => {});
        }
        toast.success(`${t.task_code ?? "Task"} completed`);
      } catch (e) {
        toast.error((e as Error).message || "Could not update the task");
      } finally {
        dismissAlert(taskId);
        void refreshRef.current();
      }
    },
    [userId, dismissAlert],
  );

  const present = useCallback(
    (info: RunningTaskAlertInfo) => {
      if (!info.planned_alert_at || !info.auto_pause_at) return;
      const key = `${info.id}:${info.planned_alert_at}`;
      if (shownKeyRef.current === key) return;
      shownKeyRef.current = key;

      const remainingMs = Date.parse(info.auto_pause_at) - serverNow();
      if (remainingMs <= 0) return; // the server is about to auto-pause; nothing to ask any more
      const mins = Math.max(1, Math.ceil(remainingMs / 60_000));
      const name = info.task_name;
      const planned = fmtHours(Number(info.planned_hours ?? 0));
      const body = `Your planned ${planned} for '${name}' is complete. Mark as Done, or it will auto-pause in ${mins === 1 ? "1 minute" : `${mins} minutes`}.`;

      // Custom toast: three buttons (sonner's built-in toast only has two).
      toast.custom(
        (id) => (
          <div className="toast-card relative flex w-[356px] max-w-full items-start gap-3 py-3.5 pl-4 pr-10 max-[600px]:w-full">
            <button
              type="button"
              aria-label="Close"
              title="Close (the timer still auto-pauses on time)"
              className="toast-close absolute right-2.5 top-3 grid size-6 cursor-pointer place-items-center rounded-md"
              onClick={() => toast.dismiss(id)}
            >
              {toastIcons.close}
            </button>
            <span className="mt-px shrink-0">{toastIcons.warning}</span>
            <div className="min-w-0 flex-1">
              <p className="toast-title">Planned time reached</p>
              <p className="toast-description mt-0.5">{body}</p>
              <div className="mt-2.5 flex flex-wrap gap-1">
                <button
                  type="button"
                  className="rounded-md bg-primary px-2 py-1 text-xs font-medium text-primary-foreground hover:opacity-90"
                  onClick={() => {
                    toast.dismiss(id);
                    void runAction("mark-done", info.id);
                  }}
                >
                  Mark Done
                </button>
                <button
                  type="button"
                  className="rounded-md border border-border bg-muted px-2 py-1 text-xs font-medium hover:bg-accent"
                  onClick={() => {
                    toast.dismiss(id);
                    void runAction("extend", info.id);
                  }}
                >
                  Extend +{EXTEND_LABEL}
                </button>
                <button
                  type="button"
                  className="rounded-md border border-border bg-muted px-2 py-1 text-xs font-medium hover:bg-accent"
                  onClick={() => {
                    toast.dismiss(id);
                    void runAction("pause-now", info.id);
                  }}
                >
                  Pause Now
                </button>
              </div>
            </div>
          </div>
        ),
        { id: toastId(info.id), duration: remainingMs },
      );

      // Sound + OS notification once per alert across all open tabs (first tab to see it wins).
      try {
        if (localStorage.getItem(SEEN_KEY) === key) return;
        localStorage.setItem(SEEN_KEY, key);
      } catch {
        /* storage blocked: every tab alerts, still correct */
      }
      if (isNotifSoundEnabled()) playSonarPing();
      void showOsNotification(info, body);
    },
    [runAction],
  );

  const schedule = useCallback(
    (info: RunningTaskAlertInfo | null) => {
      clearTimers();
      const prev = infoRef.current;
      infoRef.current = info;
      if (prev && (!info || info.id !== prev.id || !info.planned_alert_at)) dismissAlert(prev.id);
      if (!info) return;

      // Pending: show it (also after a reload) and re-read when the server should have auto-paused.
      if (info.planned_alert_at && info.auto_pause_at) {
        present(info);
        const wait = Date.parse(info.auto_pause_at) - serverNow();
        later(() => void refreshRef.current(), wait + 4000);
        later(() => void refreshRef.current(), wait + 20_000);
        return;
      }

      // Not alerted yet: claim at the instant worked time reaches the plan.
      const plan = Number(info.planned_hours ?? 0);
      const banked = Number(info.system_hours ?? 0);
      if (info.status !== "In Progress" || !(plan > 0) || banked >= plan || plan - banked > 8)
        return;
      const dueAt = Date.parse(info.started_at) + (plan - banked) * 3_600_000;
      const claim = async () => {
        try {
          const r = await claimPlannedAlertFn({ data: { taskId: info.id } });
          if (r.state === "not_due") {
            later(() => void claim(), r.dueInMs + 250);
            return;
          }
        } catch (e) {
          console.warn("Planned-hours claim failed:", e);
        }
        void refreshRef.current();
      };
      later(() => void claim(), dueAt - serverNow());
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [present, dismissAlert],
  );

  const refresh = useCallback(async () => {
    if (!userId) return;
    if (busyRef.current) {
      dirtyRef.current = true; // a change arrived mid-read: read again right after
      return;
    }
    busyRef.current = true;
    try {
      const r = (await getRunningTaskAlertFn()) as RunningTaskAlertInfo | null;
      if (r) skewRef.current = Date.parse(r.server_now) - Date.now();
      schedule(r);
    } catch {
      /* offline / signed out: keep current state, next trigger retries */
    } finally {
      busyRef.current = false;
      if (dirtyRef.current) {
        dirtyRef.current = false;
        void refreshRef.current();
      }
    }
  }, [userId, schedule]);
  refreshRef.current = refresh;

  // Load on mount / reload, and whenever the tab is brought back (background timers are throttled).
  useEffect(() => {
    if (!userId) return;
    void refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      clearTimers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, refresh]);

  // Cross-tab / cross-device sync: any change to the user's tasks re-reads the running task.
  useRealtimeTasks(
    () => void refreshRef.current(),
    "planned-alert-rt",
    userId ? { kind: "assignee", userId } : { kind: "all" },
    !!userId,
  );

  // Notification buttons (service worker -> window) and the cold-start URL fallback.
  useEffect(() => {
    if (!userId) return;
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { type?: string; action?: AlertAction; taskId?: string } | undefined;
      if (
        d?.type === "planned-alert-action" &&
        d.taskId &&
        (d.action === "mark-done" || d.action === "pause-now" || d.action === "extend")
      ) {
        void runAction(d.action, d.taskId);
      }
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);

    const params = new URLSearchParams(window.location.search);
    const action = params.get("plannedAlertAction");
    const taskId = params.get("plannedAlertTask");
    if (taskId && (action === "mark-done" || action === "pause-now" || action === "extend")) {
      params.delete("plannedAlertAction");
      params.delete("plannedAlertTask");
      const qs = params.toString();
      window.history.replaceState(
        null,
        "",
        window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash,
      );
      void runAction(action, taskId);
    }
    return () => navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, [userId, runAction]);

  return null;
}
