/**
 * The current access token, kept in memory only (never in localStorage), so it is gone when the tab
 * closes and cannot be read from storage. The lasting session is the HttpOnly cookie, which scripts
 * cannot read. Written by ./auth.ts; everything else only reads.
 */
let current: { token: string; expiresAt: number } | null = null;

export function setAccessToken(token: string | null, expiresInSeconds = 0): void {
  current = token ? { token, expiresAt: Date.now() + expiresInSeconds * 1000 } : null;
}

export function getAccessToken(): string | null {
  return current?.token ?? null;
}

/** Milliseconds until the token expires (0 when there is none). */
export function accessTokenLifetime(): number {
  return current ? Math.max(0, current.expiresAt - Date.now()) : 0;
}
