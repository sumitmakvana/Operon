/**
 * Shared building blocks for every Operon email: table layout and inline styles (Gmail, Outlook, Apple
 * Mail), with a <style> block that only adds dark mode and small-screen tweaks where clients support it.
 * No images, icons or emoji. The same colours are used by the page an email button opens.
 */

export const EMAIL_COLORS = {
  page: "#f4f4f5",
  card: "#ffffff",
  panel: "#fafafa",
  border: "#e4e4e7",
  text: "#18181b",
  muted: "#52525b",
  subtle: "#71717a",
  button: "#18181b",
  buttonText: "#ffffff",
} as const;

export const EMAIL_DARK_COLORS = {
  page: "#0f0f10",
  card: "#18181b",
  panel: "#202024",
  border: "#2e2e33",
  text: "#f4f4f5",
  muted: "#c4c4cc",
  subtle: "#a1a1aa",
  button: "#f4f4f5",
  buttonText: "#18181b",
} as const;

export type Tone = "neutral" | "success" | "warning" | "danger";

const TONES: Record<Tone, { bg: string; text: string; border: string }> = {
  neutral: { bg: "#f4f4f5", text: "#3f3f46", border: "#e4e4e7" },
  success: { bg: "#f0fdf4", text: "#166534", border: "#bbf7d0" },
  warning: { bg: "#fffbeb", text: "#92400e", border: "#fde68a" },
  danger: { bg: "#fef2f2", text: "#991b1b", border: "#fecaca" },
};

export const FONT =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export const escapeHtml = (v: string | null | undefined) =>
  (v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Drops emoji (with their modifiers) from system-written titles and subjects. */
export const stripEmoji = (v: string) =>
  v
    .replace(/(?![©®™])\p{Extended_Pictographic}[\uFE0F\u200D\p{Emoji_Modifier}]*/gu, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

const c = EMAIL_COLORS;

/** One line or block of text. `html` must already be escaped. */
export function text(
  html: string,
  {
    size = 14,
    tone = "text",
    weight = 400,
    margin = "0",
  }: { size?: number; tone?: "text" | "muted" | "subtle"; weight?: number; margin?: string } = {},
): string {
  return `<div class="em-${tone}" style="font-family:${FONT};font-size:${size}px;line-height:1.55;font-weight:${weight};color:${c[tone]};margin:${margin};word-break:break-word;">${html}</div>`;
}

export function pill(label: string, tone: Tone = "neutral"): string {
  const t = TONES[tone];
  return `<span class="em-pill-${tone}" style="display:inline-block;font-family:${FONT};font-size:11px;line-height:16px;font-weight:600;padding:2px 8px;border-radius:999px;border:1px solid ${t.border};background-color:${t.bg};color:${t.text};white-space:nowrap;">${escapeHtml(label)}</span>`;
}

/** A button that keeps its size in Outlook (padding lives on the cell there). */
export function button(
  href: string,
  label: string,
  { variant = "primary", small = false }: { variant?: "primary" | "secondary"; small?: boolean } = {},
): string {
  const primary = variant === "primary";
  const pad = small ? "7px 14px" : "11px 22px";
  const bg = primary ? c.button : c.card;
  const fg = primary ? c.buttonText : c.text;
  const edge = primary ? c.button : c.border;
  const kind = primary ? "em-btn" : "em-btn2";
  return `<table role="presentation" border="0" cellspacing="0" cellpadding="0" class="em-btn-wrap" style="display:inline-block;vertical-align:middle;margin:4px 8px 4px 0;border-collapse:separate;"><tr><td class="${kind}" align="center" bgcolor="${bg}" style="border-radius:8px;border:1px solid ${edge};background-color:${bg};mso-padding-alt:${pad};"><a class="${kind}-a" href="${escapeHtml(href)}" target="_blank" style="display:inline-block;padding:${pad};font-family:${FONT};font-size:${small ? 12 : 14}px;line-height:18px;font-weight:600;color:${fg};text-decoration:none;white-space:nowrap;">${escapeHtml(label)}</a></td></tr></table>`;
}

/** A bordered block; `tone` adds a coloured left edge. */
export function panel(html: string, tone?: Tone): string {
  const edge = tone ? `border-left:3px solid ${TONES[tone].text};` : "";
  return `<table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="margin:0 0 10px 0;border-collapse:separate;"><tr><td class="em-panel" style="padding:14px 16px;border:1px solid ${c.border};${edge}border-radius:10px;background-color:${c.panel};">${html}</td></tr></table>`;
}

function styles(): string {
  const d = EMAIL_DARK_COLORS;
  const dark = [
    `.em-page{background-color:${d.page}!important}`,
    `.em-card{background-color:${d.card}!important;border-color:${d.border}!important}`,
    `.em-panel{background-color:${d.panel}!important;border-top-color:${d.border}!important;border-right-color:${d.border}!important;border-bottom-color:${d.border}!important}`,
    `.em-rule{border-color:${d.border}!important}`,
    `.em-text{color:${d.text}!important}`,
    `.em-muted{color:${d.muted}!important}`,
    `.em-subtle,.em-subtle a{color:${d.subtle}!important}`,
    `.em-btn{background-color:${d.button}!important;border-color:${d.button}!important}`,
    `.em-btn-a{color:${d.buttonText}!important}`,
    `.em-btn2{background-color:${d.card}!important;border-color:${d.border}!important}`,
    `.em-btn2-a{color:${d.text}!important}`,
    `.em-pill-neutral{background-color:${d.panel}!important;color:${d.muted}!important;border-color:${d.border}!important}`,
  ].join("");
  return `body{margin:0;padding:0;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
table{border-collapse:collapse;mso-table-lspace:0;mso-table-rspace:0}
@media (max-width:600px){.em-outer{padding:12px 8px!important}.em-pad{padding-left:18px!important;padding-right:18px!important}.em-heading{font-size:20px!important}}
@media (prefers-color-scheme:dark){${dark}}`;
}

export function renderEmail({
  title,
  preheader,
  label,
  tone = "neutral",
  heading,
  intro,
  content,
  origin,
  settingsLink = true,
  width = 560,
  dateLabel,
}: {
  /** Document title. */
  title: string;
  /** Inbox preview line. */
  preheader?: string;
  /** Pill above the heading. */
  label: string;
  tone?: Tone;
  heading: string;
  intro?: string;
  /** Escaped HTML for the body of the card. */
  content: string;
  origin: string;
  /** Link to notification settings in the footer (not for account emails). */
  settingsLink?: boolean;
  width?: number;
  dateLabel?: string;
}): string {
  const date =
    dateLabel ??
    new Date().toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    });
  const settings = settingsLink
    ? ` &middot; <a href="${escapeHtml(`${origin}/settings/notifications`)}" style="color:${c.subtle};text-decoration:underline;">Notification settings</a>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(title)}</title>
<style>${styles()}</style>
</head>
<body class="em-page" style="margin:0;padding:0;background-color:${c.page};">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escapeHtml(preheader ?? intro ?? heading)}</div>
<table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" class="em-page" style="background-color:${c.page};">
<tr><td class="em-outer" align="center" style="padding:28px 12px;">
<!--[if mso]><table role="presentation" width="${width}" border="0" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
<table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width:${width}px;margin:0 auto;text-align:left;border-collapse:separate;">
<tr><td style="padding:0 4px 12px 4px;">
<table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0"><tr>
<td class="em-text" style="font-family:${FONT};font-size:17px;font-weight:700;letter-spacing:-0.02em;color:${c.text};">Operon</td>
<td class="em-subtle" align="right" style="font-family:${FONT};font-size:12px;color:${c.subtle};">${escapeHtml(date)}</td>
</tr></table>
</td></tr>
<tr><td class="em-card em-pad" style="background-color:${c.card};border:1px solid ${c.border};border-radius:14px;padding:28px 28px 24px 28px;">
${pill(label, tone)}
<h1 class="em-text em-heading" style="margin:12px 0 4px 0;font-family:${FONT};font-size:22px;line-height:1.3;font-weight:700;letter-spacing:-0.02em;color:${c.text};word-break:break-word;">${escapeHtml(heading)}</h1>
${intro ? text(escapeHtml(intro), { tone: "muted" }) : ""}
<div style="height:20px;line-height:20px;font-size:0;">&nbsp;</div>
${content}
</td></tr>
<tr><td class="em-subtle" align="center" style="padding:16px 8px 0 8px;font-family:${FONT};font-size:12px;line-height:1.6;color:${c.subtle};">
Need help? Contact your Operon administrator.<br>
&copy; ${new Date().getFullYear()} Operon${settings}
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
}
