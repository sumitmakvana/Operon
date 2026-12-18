import type { AppRole } from "@/lib/types";

/**
 * Returns the signed-in user's app_role list. Runs in the browser, through PostgREST and RLS.
 */
export async function getMyRoles(): Promise<AppRole[]> {
  // Dynamically import to avoid SSR issues
  const { supabase } = await import("@/integrations/supabase/client");
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];

  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", auth.user.id);

  if (error) {
    console.error("[getMyRoles] Error fetching roles:", error.message);
    return [];
  }
  return ((data ?? []) as Array<{ role: AppRole }>).map((r) => r.role);
}
