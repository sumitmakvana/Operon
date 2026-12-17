/**
 * Backend abstraction — server-side JWT verify.
 *
 * With `BACKEND_MODE=self`, tokens issued by Operon (src/lib/auth) are verified with our own key.
 * Any other mode delegates to Supabase Auth.
 *
 * Filename uses the `.server.ts` extension so the bundler refuses any
 * client-side import.
 */
import type { JWTPayload } from "jose";

type VerifiedClaims = JWTPayload & { sub?: string; email?: string; role?: string };

export async function verifyBackendJwt(token: string): Promise<VerifiedClaims> {
  const mode = process.env.BACKEND_MODE ?? "supabase";

  if (mode === "self") {
    const { verifyAccessToken } = await import("@/lib/auth/tokens.server");
    const payload: JWTPayload = await verifyAccessToken(token);
    return {
      ...payload,
      sub: payload.sub,
      email: payload.email as string,
      role: "authenticated", // map all successfully authenticated users to the 'authenticated' role
    } as VerifiedClaims;
  }

  // Default: delegate to Supabase Auth (unchanged behaviour).
  const { createClient } = await import("@supabase/supabase-js");
  const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!);
  const { data, error } = await sb.auth.getClaims(token);
  if (error || !data) throw error ?? new Error("invalid token");
  return data.claims as VerifiedClaims;
}

