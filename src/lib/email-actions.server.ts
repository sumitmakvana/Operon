/**
 * "Mark Completed", "Start Task" and "Carry Forward" buttons in digest emails (server-only).
 *
 * The link carries a signed, expiring, single-use token bound to one user, task and action.
 *   GET  verifies the token and shows a confirmation page. It never changes anything, because mail
 *        scanners and link previews open every link in an email.
 *   POST (the page's button) verifies again, re-checks assignment and status, then acts.
 * Nothing in the request other than the token is trusted.
 */
import { USE_SHARED_HOURS_RULE } from "@/lib/task-reporting-config";
import { bankTimer } from "@/lib/task-timer.server";
import { getPool } from "@/integrations/postgres/client.server";
import { withUser } from "@/integrations/postgres/query.server";
import {
  EMAIL_ACTION_PATHS,
  isActionRedeemed,
  markActionRedeemed,
  releaseAction,
  verifyPushAction,
  type EmailAction,
  type PushActionClaims,
} from "@/lib/push-action-token.server";
import { startTaskForUser } from "@/lib/task-start.server";
import { getTodayDateStr } from "@/lib/task-date-utils";
import { checkIsWorkingDayServer, readWorkSettingsServer } from "@/lib/workday-checker.server";
import {
  EMAIL_COLORS,
  EMAIL_DARK_COLORS,
  escapeHtml,
  FONT,
  pill,
  type Tone,
} from "@/services/email-layout";

type PageKind = "success" | "info" | "error";

interface Page {
  kind: PageKind;
  title: string;
  message: string;
  taskLabel?: string;
  status?: number;
  /** Renders the confirmation button; submitting it is the only thing that changes data. */
  confirm?: { path: string; token: string; label: string };
}

/** `changed` is false when nothing was written, so the link stays usable. */
type Outcome = Page & { changed: boolean };

interface ActionTask {
  assigned_to: string | null;
  status: string;
}

const COPY: Record<EmailAction, { title: string; message: string; button: string }> = {
  "email-start": {
    title: "Start this task?",
    message: "It will move to In Progress and its timer will start. Any other running timer stops.",
    button: "Start task",
  },
  "email-complete": {
    title: "Mark this task as completed?",
    message: "It will move to Completed.",
    button: "Mark completed",
  },
  "email-carry": {
    title: "Carry this task forward?",
    message: "Its due date will move to the next working day.",
    button: "Carry forward",
  },
};

const KIND_PILL: Record<PageKind, { label: string; tone: Tone }> = {
  success: { label: "Done", tone: "success" },
  info: { label: "Notice", tone: "neutral" },
  error: { label: "Not done", tone: "danger" },
};

function pageStyles(): string {
  const c = EMAIL_COLORS;
  const d = EMAIL_DARK_COLORS;
  return `body { font-family: ${FONT}; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 16px; box-sizing: border-box; background: ${c.page}; color: ${c.text}; }
    .card { width: 100%; max-width: 420px; box-sizing: border-box; text-align: center; padding: 32px 24px; border-radius: 14px; background: ${c.card}; border: 1px solid ${c.border}; }
    .brand { font-size: 15px; font-weight: 700; letter-spacing: -0.02em; margin-bottom: 20px; }
    h1 { margin: 12px 0 8px; font-size: 20px; line-height: 1.3; letter-spacing: -0.02em; }
    p { margin: 0 0 20px; color: ${c.muted}; font-size: 14px; line-height: 1.55; }
    .task { font-weight: 600; margin: 0 0 8px; font-size: 14px; overflow-wrap: anywhere; }
    button, .btn { display: block; width: 100%; box-sizing: border-box; padding: 12px 22px; border: 1px solid ${c.button}; border-radius: 8px; font: inherit; font-size: 14px; font-weight: 600; background: ${c.button}; color: ${c.buttonText}; cursor: pointer; text-decoration: none; }
    .link { display: inline-block; margin-top: 14px; color: ${c.muted}; font-size: 13px; }
    @media (prefers-color-scheme: dark) {
      body { background: ${d.page}; color: ${d.text}; }
      .card { background: ${d.card}; border-color: ${d.border}; }
      p, .link { color: ${d.muted}; }
      button, .btn { background: ${d.button}; border-color: ${d.button}; color: ${d.buttonText}; }
    }`;
}

function render(request: Request, page: Page): Response {
  const url = new URL(request.url);
  const origin = process.env.APP_URL || `${url.protocol}//${url.host}`;
  const badge = page.confirm
    ? pill("Confirm", "warning")
    : pill(KIND_PILL[page.kind].label, KIND_PILL[page.kind].tone);
  const action = page.confirm
    ? `<form method="post" action="${escapeHtml(page.confirm.path)}">
      <input type="hidden" name="token" value="${escapeHtml(page.confirm.token)}">
      <button type="submit">${escapeHtml(page.confirm.label)}</button>
    </form>
    <a class="link" href="${escapeHtml(origin)}/my-day">Cancel and open Operon</a>`
    : `<a class="btn" href="${escapeHtml(origin)}/my-day">Open Operon</a>`;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="robots" content="noindex">
  <title>${escapeHtml(page.title)} - Operon</title>
  <style>
    ${pageStyles()}
  </style>
</head>
<body>
  <main class="card">
    <div class="brand">Operon</div>
    ${badge}
    <h1>${escapeHtml(page.title)}</h1>
    ${page.taskLabel ? `<div class="task">${escapeHtml(page.taskLabel)}</div>` : ""}
    <p>${escapeHtml(page.message)}</p>
    ${action}
  </main>
</body>
</html>`;
  return new Response(html, {
    status: page.status ?? 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      // The URL holds the token: never send it to another site, and never allow framing.
      "Referrer-Policy": "same-origin",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

const INVALID: Page = {
  kind: "error",
  title: "This link has expired",
  message: "This link is no longer valid. Open Operon to update your task.",
  status: 400,
};
const USED: Page = {
  kind: "info",
  title: "This link was already used",
  message: "Each email button works once. Open Operon to make another change.",
  status: 409,
};
const FAILED: Page = {
  kind: "error",
  title: "Something went wrong",
  message: "Your task was not changed. Try again, or update it in Operon.",
  status: 500,
};
const NOT_FOUND: Page = {
  kind: "error",
  title: "Task not found",
  message: "This task no longer exists.",
  status: 404,
};
const FORBIDDEN: Page = {
  kind: "error",
  title: "Not allowed",
  message: "This task is not assigned to you.",
  status: 403,
};

/** The page to show when the task can't be acted on from an email, or null when it can. */
function refusal(task: ActionTask | undefined, userId: string): Page | null {
  if (!task) return NOT_FOUND;
  if (task.assigned_to !== userId) return FORBIDDEN;
  if (task.status === "Completed") {
    return {
      kind: "info",
      title: "Task already completed",
      message: "This task is already completed. Nothing was changed.",
    };
  }
  if (task.status === "In Review") {
    return {
      kind: "info",
      title: "Task is awaiting review",
      message: "This task is with its reviewer, so it can't be changed from an email.",
      status: 409,
    };
  }
  return null;
}

/** Read-only check of the task and its assignee. */
async function inspect(
  claims: PushActionClaims,
): Promise<{ label?: string; refused: Page | null }> {
  const { rows } = await getPool().query<
    ActionTask & { task_code: string | null; task_name: string; is_active: boolean | null }
  >(
    `SELECT t.task_code, t.task_name, t.assigned_to, t.status::text AS status, p.is_active
       FROM public.tasks t
       LEFT JOIN public.profiles p ON p.id = $2::uuid
      WHERE t.id = $1::uuid`,
    [claims.t, claims.u],
  );
  const task = rows[0];
  if (task?.is_active === false) return { refused: FORBIDDEN };
  const refused = refusal(task, claims.u);
  // Only the assignee gets to see the task's name.
  if (!task || task.assigned_to !== claims.u) return { refused };
  return { label: `${task.task_code ? `[${task.task_code}] ` : ""}${task.task_name}`, refused };
}

async function startTask(claims: PushActionClaims): Promise<Outcome> {
  const outcome = await startTaskForUser(claims.u, claims.t, {
    source: "Started directly from email nudge",
    anyOpenStatus: true,
  });
  if (outcome.result === "started") {
    return {
      changed: true,
      kind: "success",
      title: "Task started",
      message: "Your task is now In Progress and the timer has started.",
    };
  }
  if (outcome.result === "already_in_progress") {
    return {
      changed: false,
      kind: "info",
      title: "Task already in progress",
      message: "This task was already started. Nothing else to do.",
    };
  }
  return {
    changed: false,
    kind: "error",
    title: "Could not start task",
    message: outcome.message,
    status: 409,
  };
}

async function completeTask(claims: PushActionClaims): Promise<Outcome> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<ActionTask>(
      "SELECT assigned_to, status::text AS status FROM public.tasks WHERE id = $1 FOR UPDATE",
      [claims.t],
    );
    const refused = refusal(rows[0], claims.u);
    if (refused) {
      await client.query("ROLLBACK");
      return { ...refused, changed: false };
    }
    // A running timer is stopped and saved, so the work is not lost. No hours are typed in here.
    if (USE_SHARED_HOURS_RULE) {
      const timer = await client.query<{ started_at: string | null; system_hours: number | null }>(
        `SELECT started_at::text AS started_at, system_hours FROM public.tasks WHERE id = $1`,
        [claims.t],
      );
      const startedAt = timer.rows[0]?.started_at;
      if (startedAt) {
        const elapsed = await bankTimer(client, {
          taskId: claims.t,
          userId: claims.u,
          startedAt,
          endedBy: "completed",
        });
        await client.query(`UPDATE public.tasks SET started_at = NULL, system_hours = $1 WHERE id = $2`, [
          Number(timer.rows[0]?.system_hours ?? 0) + elapsed,
          claims.t,
        ]);
      }
    }
    await client.query(
      `UPDATE public.tasks
          SET status = 'Completed', version = version + 1, completed_at = NOW(),
              updated_at = NOW(), updated_by = $2
        WHERE id = $1`,
      [claims.t, claims.u],
    );
    await client.query(
      `INSERT INTO public.task_history (task_id, old_status, new_status, updated_by, comment)
       VALUES ($1, $2, 'Completed', $3, 'Completed directly from email nudge')`,
      [claims.t, rows[0].status, claims.u],
    );
    await client.query("COMMIT");
    return {
      changed: true,
      kind: "success",
      title: "Task completed",
      message: "Your task is now marked as Completed.",
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** First working day after today (IST), skipping non-workdays and holidays. */
async function nextWorkingDate(): Promise<string> {
  const workdays = (await readWorkSettingsServer({ throwOnError: true }))?.workdays ?? null;
  const day = new Date(`${getTodayDateStr("Asia/Kolkata")}T00:00:00Z`);
  for (let i = 0; i < 31; i++) {
    day.setUTCDate(day.getUTCDate() + 1);
    const date = day.toISOString().slice(0, 10);
    if ((await checkIsWorkingDayServer(date, workdays, { throwOnError: true })).isWorkingDay) {
      return date;
    }
  }
  throw new Error("no working day in the next 31 days");
}

/**
 * Runs as the token's user: carry_task_forward() refuses callers without an identity. That identity
 * comes from the verified token, never from the request.
 */
async function carryTask(claims: PushActionClaims): Promise<Outcome> {
  const toDate = await nextWorkingDate();
  return withUser(claims.u, async (client) => {
    const { rows } = await client.query<
      ActionTask & { version: number; already_later: boolean | null }
    >(
      `SELECT assigned_to, status::text AS status, version, due_date >= $2::date AS already_later
         FROM public.tasks WHERE id = $1 FOR UPDATE`,
      [claims.t, toDate],
    );
    const refused = refusal(rows[0], claims.u);
    if (refused) return { ...refused, changed: false };
    const { version, already_later } = rows[0];
    if (already_later) {
      return {
        changed: false,
        kind: "info",
        title: "Nothing to carry forward",
        message: `This task is already due on or after ${toDate}.`,
      };
    }
    await client.query("SELECT public.carry_task_forward($1::uuid, $2::date, 'manual', $3::int)", [
      claims.t,
      toDate,
      version,
    ]);
    return {
      changed: true,
      kind: "success",
      title: "Task carried forward",
      message: `Your task is now due on ${toDate}.`,
    };
  });
}

const RUN: Record<EmailAction, (claims: PushActionClaims) => Promise<Outcome>> = {
  "email-start": startTask,
  "email-complete": completeTask,
  "email-carry": carryTask,
};

/** GET and POST handlers for one email button. */
export function emailActionHandlers(action: EmailAction) {
  return {
    GET: async ({ request }: { request: Request }): Promise<Response> => {
      const token = new URL(request.url).searchParams.get("token");
      const claims = verifyPushAction(token, action);
      if (!claims || !token) return render(request, INVALID);
      if (isActionRedeemed(claims)) return render(request, USED);
      try {
        const { label, refused } = await inspect(claims);
        if (refused) return render(request, { ...refused, taskLabel: label });
        const { title, message, button } = COPY[action];
        return render(request, {
          kind: "success",
          title,
          message,
          taskLabel: label,
          confirm: { path: EMAIL_ACTION_PATHS[action], token, label: button },
        });
      } catch (err) {
        console.error(`[${action}] confirmation page failed:`, (err as Error).message);
        return render(request, FAILED);
      }
    },

    POST: async ({ request }: { request: Request }): Promise<Response> => {
      let token: unknown;
      try {
        if (Number(request.headers.get("content-length") ?? 0) > 4096) {
          return render(request, { ...INVALID, status: 413 });
        }
        token = (await request.formData()).get("token");
      } catch {
        return render(request, INVALID);
      }
      const claims = verifyPushAction(token, action);
      if (!claims) return render(request, INVALID);
      if (!markActionRedeemed(claims)) return render(request, USED);

      let changed = false;
      try {
        const { label, refused } = await inspect(claims);
        if (refused) return render(request, { ...refused, taskLabel: label });
        const outcome = await RUN[action](claims);
        changed = outcome.changed;
        return render(request, { ...outcome, taskLabel: label });
      } catch (err) {
        console.error(`[${action}] failed:`, (err as Error).message);
        return render(request, FAILED);
      } finally {
        // Only a change uses the link up; after a refusal or an error it can be tried again.
        if (!changed) releaseAction(claims);
      }
    },
  };
}
