import {
  button,
  EMAIL_COLORS,
  escapeHtml,
  panel,
  pill,
  renderEmail,
  text,
} from "@/services/email-layout";

export interface EodReportData {
  dateStr: string;
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  inReviewTasks?: number;
  todoTasks?: number;
  blockedTasks: number;
  pendingTasks: number;
  overdueTasks?: number;
  completionRate: number;
  memberSummaries: Array<{
    name: string;
    completedCount: number;
    inProgressCount: number;
    inReviewCount?: number;
    todoCount?: number;
    blockedCount: number;
    pendingCount: number;
    overdueCount?: number;
    overdueDates?: string;
    totalCount?: number;
    tasks?: Array<{ code: string; name: string; status: string; dueDate?: string | null; remarks?: string | null }>;
  }>;
  blockedAlerts: Array<{ code: string; name: string; memberName: string; reason: string; duration?: string }>;
  todayCompletedTasksList?: Array<{ code: string; name: string; memberName: string }>;
  todayInProgressTasksList?: Array<{ code: string; name: string; memberName: string }>;
  upcomingDeadlines?: Array<{ dateLabel: string; name: string; priority: string }>;
  teamHealthScore?: number;
  healthDelta?: string;
  dashboardUrl?: string;
  appName?: string;
}


export function generateEodHtmlReport(data: EodReportData): string {
  const {
    dateStr,
    totalTasks,
    completedTasks,
    inProgressTasks,
    inReviewTasks = 0,
    todoTasks = 0,
    blockedTasks,
    pendingTasks,
    overdueTasks = 0,
    completionRate,
    memberSummaries,
    blockedAlerts,
    teamHealthScore: passedHealthScore,
    healthDelta,
    dashboardUrl = "https://operon.noesisanalytics.co.in/",
  } = data;

  // Compute team health score and delta
  const healthScore =
    passedHealthScore !== undefined
      ? passedHealthScore
      : Math.max(
          5,
          Math.min(
            100,
            Math.round(
              completionRate * 0.6 +
                (totalTasks > 0 ? (completedTasks / totalTasks) * 40 : 0),
            ),
          ),
        );
  // Members with their completion rate; the top three are by rate, then by completed count.
  const members = memberSummaries.map((m) => {
    const inReview = m.inReviewCount ?? 0;
    const todo = m.todoCount ?? m.pendingCount ?? 0;
    const total =
      m.totalCount ??
      m.completedCount + m.inProgressCount + inReview + todo + m.blockedCount;
    return {
      ...m,
      inReview,
      todo,
      total,
      overdue: m.overdueCount ?? 0,
      progress: total > 0 ? Math.round((m.completedCount / total) * 100) : 0,
    };
  });
  const top = [...members]
    .sort((a, b) => b.progress - a.progress || b.completedCount - a.completedCount)
    .slice(0, 3);

  const base = dashboardUrl.replace(/\/+$/, "");
  const section = (label: string) =>
    text(escapeHtml(label), { size: 13, weight: 700, margin: "22px 0 8px 0" });

  const kpis: Array<[string, number]> = [
    ["Total", totalTasks],
    ["Active", inProgressTasks],
    ["Done", completedTasks],
    ["Pending", pendingTasks],
    ["Blocked", blockedTasks],
  ];
  const kpiRow = `<table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="table-layout:fixed;"><tr>${kpis
    .map(
      ([label, value]) =>
        `<td class="em-rule" align="center" style="border:1px solid ${EMAIL_COLORS.border};padding:10px 2px;">${text(String(value), { size: 20, weight: 700 })}${text(label, { size: 11, tone: "subtle" })}</td>`,
    )
    .join("")}</tr></table>`;

  const blocked = blockedAlerts.length
    ? blockedAlerts
        .slice(0, 5)
        .map((b) =>
          panel(
            `${text(`${b.code ? `${pill(b.code)} ` : ""}${escapeHtml(b.name)}`, { weight: 600 })}${text(
              `${escapeHtml(b.memberName)} &middot; ${escapeHtml(b.duration || b.reason)}`,
              { size: 12, tone: "subtle", margin: "2px 0 0 0" },
            )}`,
            "danger",
          ),
        )
        .join("") +
      (blockedAlerts.length > 5
        ? text(`${blockedAlerts.length - 5} more blocked`, { size: 12, tone: "subtle" })
        : "")
    : panel(text("No blocked tasks.", { size: 13, tone: "muted" }), "success");

  // One block per member instead of an eight-column table, which can't fit a phone.
  const memberRows = members.length
    ? members
        .map((m) => {
          const counts = [
            `${m.completedCount} done`,
            `${m.inProgressCount} in progress`,
            `${m.inReview} in review`,
            `${m.todo} to do`,
            `${m.blockedCount} blocked`,
          ].join(" &middot; ");
          const overdue = m.overdue
            ? ` ${pill(`${m.overdue} overdue${m.overdueDates ? `: ${m.overdueDates}` : ""}`, "warning")}`
            : "";
          return `<table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0"><tr><td class="em-rule" style="border-top:1px solid ${EMAIL_COLORS.border};padding:9px 0;">${text(
            `${escapeHtml(m.name)}${overdue}`,
            { size: 13, weight: 600 },
          )}${text(counts, { size: 12, tone: "subtle" })}</td><td class="em-rule" align="right" valign="top" style="border-top:1px solid ${EMAIL_COLORS.border};padding:9px 0 9px 8px;width:56px;">${text(
            String(m.total),
            { size: 13, weight: 700 },
          )}${text("tasks", { size: 11, tone: "subtle" })}</td></tr></table>`;
        })
        .join("")
    : text("No active members found.", { size: 13, tone: "subtle" });

  const performers = top.length
    ? panel(
        top
          .map((m, i) => text(`${i + 1}. ${escapeHtml(m.name)} &middot; ${m.progress}%`, { size: 13 }))
          .join(""),
      )
    : "";

  return renderEmail({
    title: `Operon - Daily team digest (${dateStr})`,
    preheader: `${completedTasks} done, ${inProgressTasks} active, ${blockedTasks} blocked`,
    label: "Team digest",
    heading: "Daily team digest",
    intro: `Team health ${healthScore}%${healthDelta ? ` (${healthDelta})` : ""}. Completion rate ${completionRate}%.`,
    dateLabel: dateStr,
    width: 640,
    content: [
      kpiRow,
      section("Needs action"),
      blocked,
      section("All members"),
      memberRows,
      performers ? section("Top performers") + performers : "",
      `<div style="text-align:center;margin-top:20px;">${button(`${base}/tasks`, "View all tasks")}${button(
        `${base}/team-capacity`,
        "Team capacity",
        { variant: "secondary" },
      )}${button(`${base}/blockers`, "Blockers", { variant: "secondary" })}</div>`,
    ].join(""),
    origin: base,
  });
}
