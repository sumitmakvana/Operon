/**
 * Structured, table-style operational log lines for email / notification / push / timer activity.
 * Logging only: no behaviour depends on it, and it never throws.
 *
 * Each line is a fixed-width row so the server log reads like a table:
 *   TIME (IST)              | LEVEL | AREA   | EVENT           | DETAILS
 *   2026-12-01 10:30:00.123 | INFO  | EMAIL  | SENT            | provider=smtp to=a@x.com ms=234
 */
export type OpsLevel = "INFO" | "WARN" | "ERROR";
export type OpsArea = "EMAIL" | "NOTIFY" | "PUSH" | "TIMER" | "DIGEST" | "REALTIME";

const AREA_W = 8;
const EVENT_W = 18;

function istStamp(d = new Date()): string {
  const ist = new Date(d.getTime() + 5.5 * 3600_000);
  return ist.toISOString().replace("T", " ").replace("Z", "");
}

function fmt(v: unknown): string {
  if (v === null || v === undefined) return "-";
  if (Array.isArray(v)) return v.length ? v.join(",") : "-";
  const s = String(v).replace(/\s+/g, " ").trim();
  return /\s|=/.test(s) ? JSON.stringify(s.length > 120 ? `${s.slice(0, 117)}...` : s) : s;
}

export function opsLog(
  level: OpsLevel,
  area: OpsArea,
  event: string,
  fields: Record<string, unknown> = {},
): void {
  try {
    const details = Object.entries(fields)
      .map(([k, v]) => `${k}=${fmt(v)}`)
      .join(" ");
    const line = `${istStamp()} | ${level.padEnd(5)} | ${area.padEnd(AREA_W)} | ${event.padEnd(EVENT_W)} | ${details}`;
    (level === "ERROR" ? console.error : level === "WARN" ? console.warn : console.log)(line);
  } catch {
    /* logging must never affect the caller */
  }
}

/** Header row, printed once at startup so the columns are labelled. */
export function opsLogHeader(): void {
  console.log(
    `${"TIME (IST)".padEnd(23)} | ${"LEVEL".padEnd(5)} | ${"AREA".padEnd(AREA_W)} | ${"EVENT".padEnd(EVENT_W)} | DETAILS`,
  );
  console.log(`${"-".repeat(23)}-+-${"-".repeat(5)}-+-${"-".repeat(AREA_W)}-+-${"-".repeat(EVENT_W)}-+-${"-".repeat(40)}`);
}

/** Elapsed-milliseconds helper: `const t = opsTimer(); ... t()`. */
export function opsTimer(): () => number {
  const start = Date.now();
  return () => Date.now() - start;
}
