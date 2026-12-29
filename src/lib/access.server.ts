import { withUser } from "@/integrations/postgres/query.server";

/**
 * Stops the request unless the caller is a manager or admin. Needed wherever a server function reads or
 * sends data with the admin client, because row-level security does not apply there.
 */
export async function requireManager(userId: string): Promise<void> {
  const ok = await withUser(userId, async (client) => {
    const res = await client.query<{ is_manager_or_admin: boolean }>(
      `SELECT public.is_manager_or_admin($1)`,
      [userId],
    );
    return res.rows[0]?.is_manager_or_admin === true;
  });
  if (!ok) throw new Error("Only managers and admins can do this.");
}

/**
 * Column names cannot be bound as SQL parameters, so names that come from the browser must be checked
 * before they are put into a statement.
 */
export function assertColumnNames(names: string[], allowed?: ReadonlySet<string>): void {
  const bad = names.find((n) => !/^[a-z][a-z0-9_]*$/.test(n) || (allowed && !allowed.has(n)));
  if (bad !== undefined) throw new Error("Unknown field in the request.");
}
