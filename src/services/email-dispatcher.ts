import nodemailer from "nodemailer";
import { opsLog, opsTimer } from "@/lib/ops-log.server";

interface SendEmailOptions {
  to: string[];
  subject: string;
  html: string;
  attachments?: Array<{
    filename: string;
    content: string; // base64 string content
  }>;
  /**
   * Mail the recipient just asked for (password reset, invite). Skips the spam throttles, which drop a
   * message yet report success, and reports a blocklisted address as a failure.
   */
  transactional?: boolean;
}

// In-memory token cache to avoid acquiring a new token on every send
let msTokenCache: { token: string; expiresAt: number } | null = null;

async function getGraphAccessToken(
  tenantId: string,
  clientId: string,
  clientSecret: string,
): Promise<string> {
  const now = Date.now();
  if (msTokenCache && msTokenCache.expiresAt > now + 60000) {
    return msTokenCache.token;
  }

  const tokenUrl = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: "https://graph.microsoft.com/.default",
    grant_type: "client_credentials",
  });

  const res = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to acquire Microsoft Graph OAuth2 token (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { access_token: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error("No access_token returned by Microsoft Identity platform");
  }

  const expiresIn = data.expires_in || 3600;
  msTokenCache = {
    token: data.access_token,
    expiresAt: now + expiresIn * 1000,
  };

  return data.access_token;
}

async function sendViaMicrosoftGraph(
  options: SendEmailOptions,
  tenantId: string,
  clientId: string,
  clientSecret: string,
  senderEmail: string,
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const token = await getGraphAccessToken(tenantId, clientId, clientSecret);
    const endpoint = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(senderEmail)}/sendMail`;

    const toRecipients = options.to.map((email) => ({
      emailAddress: { address: email.trim() },
    }));

    const attachments = options.attachments?.map((a) => ({
      "@odata.type": "#microsoft.graph.fileAttachment",
      name: a.filename,
      contentBytes: a.content,
    }));

    const message: Record<string, any> = {
      subject: options.subject,
      body: {
        contentType: "HTML",
        content: options.html,
      },
      toRecipients,
    };

    if (attachments && attachments.length > 0) {
      message.attachments = attachments;
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message,
        saveToSentItems: "true",
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (res.status === 202 || res.status === 200) {
      opsLog("INFO", "EMAIL", "PROVIDER_OK", { provider: "msgraph", http: res.status, to: options.to });
      console.log(`[EmailDispatcher] Sent via Microsoft Graph API to ${options.to.join(", ")}`);
      return { success: true, messageId: `msgraph-${Date.now()}` };
    }

    const errText = await res.text();
    opsLog("ERROR", "EMAIL", "PROVIDER_FAIL", { provider: "msgraph", http: res.status, to: options.to, error: errText.slice(0, 200) });
    console.error(`[EmailDispatcher] Microsoft Graph API Error (${res.status}):`, errText);
    return { success: false, error: `Microsoft Graph API Error (${res.status}): ${errText}` };
  } catch (err) {
    opsLog("ERROR", "EMAIL", "PROVIDER_FAIL", { provider: "msgraph", to: options.to, error: (err as Error).message });
    console.error("[EmailDispatcher] Microsoft Graph Delivery Error:", err);
    return { success: false, error: (err as Error).message };
  }
}

const globalEmailDedupeCache = new Map<string, number>();
const globalSentTimestamps: number[] = [];
const recipientLastSentMap = new Map<string, number>();
const dailyDigestLockMap = new Map<string, boolean>();

/**
 * Drop recipients whose profile is deactivated (profiles.is_active = false). Addresses with no profile
 * (e.g. an extra digest recipient) are kept. If the lookup fails, everyone is kept so email for active
 * members never stops because of this check.
 */
async function withoutInactiveRecipients(to: string[]): Promise<string[]> {
  try {
    const { getPool } = await import("@/integrations/postgres/client.server");
    const { rows } = await getPool().query<{ email: string }>(
      `SELECT lower(trim(email)) AS email FROM public.profiles
        WHERE is_active = false AND lower(trim(email)) = ANY($1::text[])`,
      [to.map((e) => e.trim().toLowerCase())],
    );
    if (rows.length === 0) return to;
    const inactive = new Set(rows.map((r) => r.email));
    console.log(`[EmailDispatcher] Skipping inactive recipient(s): ${[...inactive].join(", ")}`);
    return to.filter((e) => !inactive.has(e.trim().toLowerCase()));
  } catch (err) {
    console.warn("[EmailDispatcher] Inactive-recipient check failed, sending to all:", (err as Error).message);
    return to;
  }
}

export async function sendEodEmail(
  options: SendEmailOptions,
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const elapsed = opsTimer();
  opsLog("INFO", "EMAIL", "REQUEST", { to: options.to, subject: options.subject, attachments: options.attachments?.length ?? 0 });
  if (!options.to || options.to.length === 0) {
    opsLog("WARN", "EMAIL", "REJECTED", { reason: "no_recipients", subject: options.subject });
    return { success: false, error: "No recipient emails specified" };
  }

  // Never email blocked addresses (e.g. demo/placeholder accounts) listed in EMAIL_BLOCKLIST.
  const blocked = (process.env.EMAIL_BLOCKLIST ?? "")
    .split(/[,;\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (blocked.length > 0) {
    const kept = options.to.filter((e) => !blocked.includes(e.trim().toLowerCase()));
    if (kept.length !== options.to.length) {
      console.log(`[EmailDispatcher] Skipping blocklisted recipient(s) (EMAIL_BLOCKLIST)`);
      opsLog("INFO", "EMAIL", "SUPPRESSED", { reason: "blocklist", removed: options.to.length - kept.length, remaining: kept.length });
    }
    options = { ...options, to: kept };
    if (options.to.length === 0) {
      if (options.transactional) return { success: false, error: "Recipient is in EMAIL_BLOCKLIST" };
      return { success: true, messageId: `suppressed-blocklisted-recipient-${Date.now()}` };
    }
  }

  // Never email deactivated members (members who left the company).
  options = { ...options, to: await withoutInactiveRecipients(options.to) };
  if (options.to.length === 0) {
    opsLog("INFO", "EMAIL", "SUPPRESSED", { reason: "all_recipients_inactive", subject: options.subject });
    return { success: true, messageId: `suppressed-inactive-recipient-${Date.now()}` };
  }

  const { to, subject, html } = options;

  const now = Date.now();
  const normalizedRecipients = to.map((e) => e.trim().toLowerCase()).sort();
  const todayStr = new Date().toISOString().slice(0, 10);

  // 1. Daily Digest Lock: Ensure no user receives duplicate SOD/EOD digest email on the same day
  const isDigestEmail =
    subject.includes("End of Day Check-in") ||
    subject.includes("EOD Check-in") ||
    subject.includes("EOD Team Digest") ||
    subject.includes("Action Required: Start your first task") ||
    subject.includes("Start Your Day on Operon");

  if (isDigestEmail) {
    const digestType = subject.includes("Team") ? "team_digest" : "user_digest";
    for (const email of normalizedRecipients) {
      const lockKey = `${digestType}_${email}_${todayStr}`;
      if (dailyDigestLockMap.get(lockKey)) {
        opsLog("WARN", "EMAIL", "SUPPRESSED", { reason: "daily_digest_duplicate", type: digestType, to: email, date: todayStr });
        console.warn(`[EmailDispatcher] Suppressing duplicate daily ${digestType} email to ${email} for ${todayStr}`);
        return { success: true, messageId: `suppressed-daily-digest-duplicate-${now}` };
      }
    }
  }

  // 2. Global Burst Protection Circuit Breaker: Max 25 emails per 60 seconds across the entire app
  while (globalSentTimestamps.length > 0 && now - globalSentTimestamps[0] > 60000) {
    globalSentTimestamps.shift();
  }
  if (!options.transactional && globalSentTimestamps.length >= 25) {
    opsLog("ERROR", "EMAIL", "RATE_LIMITED", { scope: "global", limit: "25/min", subject });
    console.error(
      `[EmailDispatcher] CRITICAL SAFETY TRIGGERED: Global email burst rate limit (25 emails/min) exceeded! Suppressing email to prevent mass spam storm.`,
    );
    return {
      success: false,
      error: "Global email rate limit (25/min) reached. Email suppressed for safety.",
    };
  }

  // 3. Per-Recipient Short-Term Rate Limiter: Minimum 10 seconds between emails to the same recipient
  for (const email of options.transactional ? [] : normalizedRecipients) {
    const lastSent = recipientLastSentMap.get(email);
    if (lastSent && now - lastSent < 10000) {
      opsLog("WARN", "EMAIL", "RATE_LIMITED", { scope: "recipient", to: email, sinceLastMs: now - lastSent, limit: "10s" });
      console.warn(`[EmailDispatcher] Per-recipient rate limit active for ${email} (<10s). Suppressing duplicate email.`);
      return { success: true, messageId: `suppressed-recipient-ratelimit-${now}` };
    }
  }

  // 4. Global Exact Subject & Recipient Deduplication Guard (60-second window)
  const dedupeKey = `${normalizedRecipients.join(",")}_${subject}`;
  const lastSentTime = globalEmailDedupeCache.get(dedupeKey);
  if (!options.transactional && lastSentTime && now - lastSentTime < 60000) {
    opsLog("INFO", "EMAIL", "SUPPRESSED", { reason: "duplicate_60s", to, subject });
    console.log(`[EmailDispatcher] Suppressing duplicate email send within 60s: ${dedupeKey}`);
    return { success: true, messageId: `suppressed-duplicate-${now}` };
  }

  const recordSuccessMarkers = () => {
    if (options.transactional) return; // must not use up the budget of normal notifications
    globalEmailDedupeCache.set(dedupeKey, now);
    globalSentTimestamps.push(now);
    for (const email of normalizedRecipients) {
      recipientLastSentMap.set(email, now);
      if (isDigestEmail) {
        const digestType = subject.includes("Team") ? "team_digest" : "user_digest";
        dailyDigestLockMap.set(`${digestType}_${email}_${todayStr}`, true);
      }
    }
  };

  // 1. Try Microsoft Graph API if configured (Azure AD / Office 365 OAuth2 Client Credentials)
  const msTenantId = process.env.MS_TENANT_ID;
  const msClientId = process.env.MS_CLIENT_ID;
  const msClientSecret = process.env.MS_CLIENT_SECRET;
  const msSenderEmail = process.env.MS_SENDER_EMAIL || process.env.EMAIL_FROM?.match(/<([^>]+)>/)?.[1];

  let result: { success: boolean; messageId?: string; error?: string };

  if (msTenantId && msClientId && msClientSecret && msSenderEmail) {
    result = await sendViaMicrosoftGraph(
      options,
      msTenantId,
      msClientId,
      msClientSecret,
      msSenderEmail,
    );
    if (result.success) recordSuccessMarkers();
    opsLog(result.success ? "INFO" : "ERROR", "EMAIL", result.success ? "SENT" : "FAILED", { provider: "msgraph", to, subject, messageId: result.messageId, ms: elapsed(), error: result.error });
    return result;
  }

  // 2. Try SMTP if configured (Gmail / Google Workspace / Custom SMTP) — allows sending to ANY recipient email!
  const smtpHost = process.env.SMTP_HOST;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;

  if (smtpHost && smtpUser && smtpPass) {
    try {
      const port = Number(process.env.SMTP_PORT) || 465;
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port,
        secure: port === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });

      const info = await transporter.sendMail({
        from: process.env.EMAIL_FROM || `Operon Notifications <${smtpUser}>`,
        to,
        subject,
        html,
        attachments: options.attachments?.map((a) => ({
          filename: a.filename,
          content: Buffer.from(a.content, "base64"),
        })),
      });

      console.log(
        `[EmailDispatcher] Sent via SMTP to ${to.join(", ")}. MessageId: ${info.messageId}`,
      );
      recordSuccessMarkers();
      opsLog("INFO", "EMAIL", "SENT", { provider: "smtp", to, subject, messageId: info.messageId, ms: elapsed() });
      return { success: true, messageId: info.messageId };
    } catch (err) {
      opsLog("ERROR", "EMAIL", "FAILED", { provider: "smtp", to, subject, ms: elapsed(), error: (err as Error).message });
      console.error("SMTP Delivery Error:", err);
      return { success: false, error: `SMTP Error: ${(err as Error).message}` };
    }
  }

  // 3. Fallback to Resend API
  const resendApiKey = process.env.RESEND_API_KEY;

  if (resendApiKey && resendApiKey.trim() !== "") {
    try {
      const fromEmail = process.env.EMAIL_FROM || "onboarding@resend.dev";
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey.trim()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to,
          subject,
          html,
          attachments: options.attachments?.map((a) => ({
            filename: a.filename,
            content: a.content,
          })),
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (!response.ok) {
        const errText = await response.text();
        opsLog("ERROR", "EMAIL", "FAILED", { provider: "resend", http: response.status, to, subject, ms: elapsed(), error: errText.slice(0, 200) });
        console.error("Resend API Email Delivery Error:", errText);
        return { success: false, error: `Resend API Error: ${errText}` };
      }

      const resData = (await response.json()) as { id?: string };
      console.log(
        `[EmailDispatcher] Sent via Resend to ${to.join(", ")}. MessageId: ${resData.id}`,
      );
      recordSuccessMarkers();
      opsLog("INFO", "EMAIL", "SENT", { provider: "resend", to, subject, messageId: resData.id, ms: elapsed() });
      return { success: true, messageId: resData.id };
    } catch (err) {
      opsLog("ERROR", "EMAIL", "FAILED", { provider: "resend", to, subject, ms: elapsed(), error: (err as Error).message });
      console.error("Failed to send email via Resend:", err);
      return { success: false, error: (err as Error).message };
    }
  }

  opsLog("ERROR", "EMAIL", "FAILED", { reason: "no_provider_configured", to, subject });
  return {
    success: false,
    error: "No email provider (Microsoft Graph API, SMTP, or RESEND_API_KEY) configured in .env file.",
  };
}
