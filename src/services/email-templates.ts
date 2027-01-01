import { emailActionUrl } from "@/lib/push-action-token.server";
import type { Task } from "@/lib/types";
import {
  button,
  escapeHtml,
  panel,
  pill,
  renderEmail,
  stripEmoji,
  text,
  type Tone,
} from "@/services/email-layout";

interface ActionLinkOptions {
  /**
   * Include the one-click buttons (default). They let whoever receives the email act as `userId`,
   * so pass false unless the email goes only to that user.
   */
  actionLinks?: boolean;
}

const ACTION_NOTE = "Buttons work once and expire after 24 hours. You confirm on the next page.";

const codePill = (code: string | null | undefined) => (code ? `${pill(code)} ` : "");

/** "Label  value" rows. Values are escaped here. */
function facts(rows: Array<[string, string]>): string {
  return rows
    .map(([k, v]) =>
      text(`${k}: <span class="em-text" style="font-weight:600;">${escapeHtml(v)}</span>`, {
        size: 13,
        tone: "subtle",
      }),
    )
    .join("");
}

/** A task line with its buttons underneath, so long names and narrow screens never collide. */
function taskRow(
  task: { task_code?: string | null; task_name: string },
  detail: string,
  buttons: string,
): string {
  return panel(
    `${text(`${codePill(task.task_code)}${escapeHtml(task.task_name)}`, { weight: 600 })}${
      detail ? text(escapeHtml(detail), { size: 12, tone: "subtle", margin: "2px 0 0 0" }) : ""
    }<div style="margin-top:8px;">${buttons}</div>`,
  );
}

const centered = (html: string) => `<div style="text-align:center;margin-top:16px;">${html}</div>`;

/** Any single notification about a task, or a general message. */
export function getGeneralNotificationHtml(
  title: string,
  body: string,
  taskId: string | null,
  origin: string,
  assignerName: string = "Operon",
  assigneeName: string = "Team Member",
  taskCode?: string,
  taskName?: string,
  status: string = "To Do",
): string {
  const isTask = Boolean(taskId || taskName);
  const heading = stripEmoji(title);
  const tone: Tone = /blocked/i.test(heading)
    ? "danger"
    : /review|changes requested/i.test(heading)
      ? "warning"
      : "neutral";

  const details = isTask
    ? panel(
        `${text(`${codePill(taskCode)}${escapeHtml(taskName || heading)}`, { weight: 600, margin: "0 0 6px 0" })}${facts(
          [
            ["Status", status],
            ...(assignerName !== "Operon"
              ? ([["From", assignerName]] as Array<[string, string]>)
              : []),
            ["To", assigneeName],
          ],
        )}`,
      )
    : "";
  const message = body
    ? text(escapeHtml(body).replace(/\n/g, "<br>"), { tone: "muted", margin: "0 0 4px 0" })
    : "";

  return renderEmail({
    title: `Operon: ${heading}`,
    preheader: body || taskName || heading,
    label: isTask ? "Task update" : "Notification",
    tone,
    heading,
    content: `${details}${message}${centered(
      taskId
        ? button(`${origin}/tasks?taskId=${taskId}`, "View task")
        : button(`${origin}/notifications`, "Open Operon"),
    )}`,
    origin,
  });
}

/** Leave / WFH applications, status updates, cancellations and reminders. */
export function getLeaveNotificationHtml(
  title: string,
  body: string,
  type: string,
  origin: string,
): string {
  const lowerTitle = title.toLowerCase();
  const lowerBody = body.toLowerCase();
  const isWfh =
    type.startsWith("wfh_") ||
    title.toUpperCase().includes("WFH") ||
    body.toUpperCase().includes("WFH") ||
    lowerBody.includes("work from home");

  const isCancelled =
    type === "leave_cancelled" || type === "wfh_cancelled" || lowerTitle.includes("cancelled");
  const isStatusUpdated =
    type === "leave_status_updated" ||
    type === "wfh_status_updated" ||
    lowerTitle.includes("status") ||
    ["approved", "rejected", "pending"].some((v) => lowerBody.includes(`is now ${v}`));
  const isAdvanceAlert =
    type === "leave_advance_alert" ||
    type === "wfh_advance_alert" ||
    lowerTitle.includes("tomorrow") ||
    lowerTitle.includes("reminder");

  const what = isWfh ? "WFH" : "Leave";
  let heading = isWfh ? "Work from home notice" : "Leave notice";
  let intro = isWfh ? "Remote work schedule update" : "Team member availability update";
  let tone: Tone = "neutral";

  if (isCancelled) {
    heading = `${what} request cancelled`;
    intro = `A scheduled ${isWfh ? "WFH request" : "leave"} has been cancelled`;
    tone = "danger";
  } else if (isStatusUpdated) {
    heading = `${what} status updated`;
    intro = `Your ${isWfh ? "WFH" : "leave"} request status has been updated`;
    tone = lowerBody.includes("rejected")
      ? "danger"
      : lowerBody.includes("approved")
        ? "success"
        : "neutral";
  } else if (isAdvanceAlert) {
    heading = `Tomorrow: ${isWfh ? "work from home" : "leave"} reminder`;
    intro = isWfh ? "Remote work schedule alert" : "Advance team planning alert";
    tone = "warning";
  }

  return renderEmail({
    title: `${stripEmoji(title)} - Operon`,
    preheader: body,
    label: what,
    tone,
    heading,
    intro,
    content: `${panel(
      `${text(escapeHtml(stripEmoji(title)), { weight: 600, margin: "0 0 4px 0" })}${text(
        escapeHtml(body).replace(/\n/g, "<br>"),
        { size: 13, tone: "muted" },
      )}`,
    )}${centered(button(`${origin}/calendar`, "View calendar"))}`,
    origin,
  });
}

/** Evening check-in: the member's unfinished tasks with complete / carry forward buttons. */
export function getUncompletedEodTasksHtml(
  userId: string,
  tasks: Task[],
  origin: string,
  { actionLinks = true }: ActionLinkOptions = {},
): string {
  if (tasks.length === 0) {
    return renderEmail({
      title: "EOD check-in: all tasks completed - Operon",
      label: "All done",
      tone: "success",
      heading: "EOD check-in",
      intro: "You have completed all your tasks for today. Have a good evening.",
      content: centered(button(`${origin}/my-day`, "View My Day")),
      origin,
    });
  }

  let hasActions = false;
  const rows = tasks
    .map((t) => {
      // A task in review can't be changed from an email, so it only gets a link.
      const actionable = actionLinks && t.status !== "In Review";
      const completeUrl = actionable && emailActionUrl(origin, userId, t.id, "email-complete");
      const carryUrl = actionable && emailActionUrl(origin, userId, t.id, "email-carry");
      let buttons = button(`${origin}/my-day`, "Open in Operon", { small: true });
      if (completeUrl && carryUrl) {
        hasActions = true;
        buttons =
          button(completeUrl, "Mark completed", { small: true }) +
          button(carryUrl, "Carry forward", { small: true, variant: "secondary" });
      }
      return taskRow(t, `Status: ${t.status}`, buttons);
    })
    .join("");

  return renderEmail({
    title: "EOD check-in - Operon",
    label: `${tasks.length} open ${tasks.length === 1 ? "task" : "tasks"}`,
    tone: "warning",
    heading: "EOD check-in",
    intro: "Update your uncompleted tasks for today.",
    content: `${rows}${
      hasActions ? text(ACTION_NOTE, { size: 12, tone: "subtle", margin: "8px 0 0 0" }) : ""
    }${centered(button(`${origin}/my-day`, "View My Day", { variant: "secondary" }))}`,
    origin,
  });
}

/** Several assignments made together, in one email. */
export function getMultiTaskAssignmentHtml(
  userId: string,
  tasks: Array<{ id: string; task_code: string | null; task_name: string; priority: string | null }>,
  origin: string,
  assignerName: string = "Operon",
  assigneeName: string = "Team Member",
): string {
  const rows = tasks
    .map((t) =>
      taskRow(
        t,
        `Priority: ${t.priority || "Medium"}`,
        button(`${origin}/tasks?taskId=${t.id}`, "View task", {
          small: true,
          variant: "secondary",
        }),
      ),
    )
    .join("");
  const count = tasks.length;

  return renderEmail({
    title: `Operon: ${count} new tasks assigned to you`,
    label: "Task assignment",
    heading: `${count} new tasks assigned`,
    intro: `${assignerName} assigned ${count} tasks to ${assigneeName}.`,
    content: `${rows}${centered(button(`${origin}/tasks`, "View all tasks"))}`,
    origin,
  });
}

/** Morning nudge for a member with nothing planned. */
export function getZeroTasksNudgeHtml(userId: string, origin: string): string {
  return renderEmail({
    title: "Start your day on Operon",
    label: "Morning check-in",
    heading: "Start your day",
    intro: "You have no tasks planned for today. A current task list keeps your team aligned.",
    content: centered(button(`${origin}/today?openCreateTask=true`, "Add a task")),
    origin,
  });
}

/** Morning nudge for a member who has not started any task. */
export function getUnstartedTasksNudgeHtml(
  userId: string,
  tasks: Task[],
  origin: string,
  { actionLinks = true }: ActionLinkOptions = {},
): string {
  let hasActions = false;
  const rows = tasks
    .map((t) => {
      const startUrl = actionLinks && emailActionUrl(origin, userId, t.id, "email-start");
      if (startUrl) hasActions = true;
      return taskRow(
        t,
        "",
        startUrl
          ? button(startUrl, "Start task", { small: true })
          : button(`${origin}/today`, "Open in Operon", { small: true }),
      );
    })
    .join("");

  return renderEmail({
    title: "Start your first task on Operon",
    label: "Morning check-in",
    heading: "Start your first task",
    intro: "Choose a task to start.",
    content: `${rows}${
      hasActions ? text(ACTION_NOTE, { size: 12, tone: "subtle", margin: "8px 0 0 0" }) : ""
    }${centered(
      button(`${origin}/today?openCreateTask=true`, "Add a new task", { variant: "secondary" }),
    )}`,
    origin,
  });
}

/** Email with a single-use link to choose a password (forgotten password or new account). */
export function getAuthLinkHtml(opts: {
  kind: "reset" | "invite";
  name: string;
  link: string;
  origin: string;
}): string {
  const reset = opts.kind === "reset";
  const title = reset ? "Reset your Operon password" : "Set up your Operon account";
  return renderEmail({
    title,
    preheader: title,
    label: "Account",
    heading: reset ? "Reset your password" : "Welcome to Operon",
    content: `${text(
      `Hi ${escapeHtml(opts.name)},<br><br>${
        reset
          ? "We received a request to reset your password. This link works once and expires in 1 hour."
          : "An Operon account was created for you. This link works once and expires in 7 days."
      }`,
      { tone: "muted" },
    )}${centered(button(opts.link, reset ? "Reset password" : "Set password"))}<div style="word-break:break-all;">${text(
      `If the button doesn't work, open this link:<br>${escapeHtml(opts.link)}`,
      { size: 12, tone: "subtle", margin: "16px 0 0 0" },
    )}</div>${
      reset
        ? text("If you didn't ask for this, ignore this email. Your password stays the same.", {
            size: 12,
            tone: "subtle",
            margin: "12px 0 0 0",
          })
        : ""
    }`,
    origin: opts.origin,
    settingsLink: false,
  });
}
