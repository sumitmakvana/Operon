/**
 * Leave reason rule, shared by the leave dialog (client) and the leave server functions, so the
 * form and the API can never disagree. A reason is compulsory and must be a real, complete sentence
 * or phrase: not blank, not only spaces, not only numbers or symbols, not one repeated character.
 */
export const MIN_LEAVE_REASON_LENGTH = 10;
export const MIN_LEAVE_REASON_WORDS = 2;

/** Trim and collapse runs of whitespace (spaces, tabs, new lines) to a single space. */
export function normalizeLeaveReason(raw?: string | null): string {
  return (raw ?? "").replace(/\s+/g, " ").trim();
}

/** Returns an error message, or null when the reason is acceptable. */
export function leaveReasonError(raw?: string | null): string | null {
  const reason = normalizeLeaveReason(raw);
  if (!reason) return "Reason for leave is required";
  if (reason.length < MIN_LEAVE_REASON_LENGTH) {
    return `Please write a complete reason (at least ${MIN_LEAVE_REASON_LENGTH} characters)`;
  }
  const words = reason.split(" ").filter((w) => /\p{L}/u.test(w));
  if (words.length < MIN_LEAVE_REASON_WORDS) {
    return `Please write at least ${MIN_LEAVE_REASON_WORDS} words describing the reason`;
  }
  if (/^(.)\1+$/u.test(reason.replace(/\s/g, ""))) return "Please write a meaningful reason";
  return null;
}
