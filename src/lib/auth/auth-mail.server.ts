/** Emails that carry a sign-in link (server-only). */
import { sendEodEmail } from "@/services/email-dispatcher";
import { getAuthLinkHtml } from "@/services/email-templates";

/** Public address of the app. Always from configuration, never from the request's Host header. */
function publicOrigin(): string {
  const url =
    process.env.AUTH_PUBLIC_URL || process.env.APP_URL || "https://operon.noesisanalytics.co.in";
  return url.replace(/\/+$/, "");
}

/** The token sits in the URL fragment, which browsers never send to a server or write to its logs. */
export function setPasswordLink(token: string): string {
  return `${publicOrigin()}/set-password#token=${token}`;
}

export async function sendAccountLinkEmail(link: {
  kind: "invite" | "reset";
  email: string;
  name: string;
  token: string;
}) {
  const result = await sendEodEmail({
    to: [link.email],
    subject: link.kind === "reset" ? "Reset your Operon password" : "You're invited to Operon",
    html: getAuthLinkHtml({
      kind: link.kind,
      name: link.name,
      link: setPasswordLink(link.token),
      origin: publicOrigin(),
    }),
    transactional: true,
  });
  if (!result.success) console.error(`[auth] ${link.kind} email not sent:`, result.error);
  return result;
}

export const sendPasswordResetEmail = (to: { email: string; name: string; token: string }) =>
  sendAccountLinkEmail({ ...to, kind: "reset" });
