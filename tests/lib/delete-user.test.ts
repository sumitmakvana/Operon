import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ sql: [] as string[], deletedFrom: [] as string[] }));

vi.mock("@/integrations/postgres/client.server", () => ({
  getPool: () => ({
    query: async (sql: string) => {
      calls.sql.push(sql);
      return { rows: [], rowCount: 1 };
    },
  }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => ({
      delete: () => ({
        eq: async () => {
          calls.deletedFrom.push(table);
          return { error: null };
        },
      }),
    }),
    auth: { admin: { deleteUser: async () => ({ error: { message: "no auth service" } }) } },
  },
}));

import { deleteUser } from "@/lib/admin-actions";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const TARGET = "22222222-2222-4222-8222-222222222222";

const run = (role: string, target = TARGET) =>
  (deleteUser as unknown as { _handler: (a: unknown) => Promise<unknown> })._handler({
    data: target,
    context: {
      userId: ADMIN,
      supabase: { from: () => ({ select: () => ({ eq: async () => ({ data: [{ role }] }) }) }) },
    },
  });

describe("deleteUser", () => {
  beforeEach(() => {
    calls.sql.length = 0;
    calls.deletedFrom.length = 0;
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("deletes the user without changing any database function", async () => {
    await expect(run("admin")).resolves.toEqual({ success: true });
    expect(calls.deletedFrom).toContain("profiles");
    expect(calls.sql).toEqual(["DELETE FROM auth.users WHERE id = $1"]);
  });

  it("refuses non-admins and deleting yourself", async () => {
    await expect(run("manager")).rejects.toThrow("Forbidden");
    await expect(run("admin", ADMIN)).rejects.toThrow("Conflict");
    expect(calls.sql).toEqual([]);
    expect(calls.deletedFrom).toEqual([]);
  });
});
