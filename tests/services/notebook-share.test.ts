import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  asUser: [] as Array<{ user: string; sql: string; args: unknown[] }>,
  admin: [] as Array<{ sql: string; args: unknown[] }>,
  note: undefined as Record<string, unknown> | undefined,
  people: [] as Array<{ id: string; display_name: string }>,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (d: unknown) => d;
    const chain = {
      middleware: () => chain,
      validator: (v: (d: unknown) => unknown) => ((validate = v), chain),
      handler: (h: (x: unknown) => unknown) => (x: { data: unknown; userId: string }) =>
        h({ data: validate(x.data), context: { userId: x.userId } }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/postgres/query.server", () => ({
  withUser: async (user: string, fn: (c: unknown) => unknown) =>
    fn({
      query: async (sql: string, args: unknown[]) => {
        db.asUser.push({ user, sql, args });
        return { rows: sql.startsWith("SELECT") && db.note ? [db.note] : [] };
      },
    }),
}));
vi.mock("@/integrations/postgres/client.server", () => ({
  getPool: () => ({
    query: async (sql: string, args: unknown[]) => {
      db.admin.push({ sql, args });
      return { rows: sql.startsWith("SELECT") ? db.people : [] };
    },
  }),
}));

import { sendNoteCopyFn } from "@/services/notebook-share.functions";

const ME = "11111111-1111-4111-8111-111111111111";
const YOU = "22222222-2222-4222-8222-222222222222";
const NOTE = "33333333-3333-4333-8333-333333333333";
const call = (recipientId = YOU) =>
  (sendNoteCopyFn as unknown as (x: unknown) => Promise<unknown>)({
    data: { noteId: NOTE, recipientId },
    userId: ME,
  });
const writes = () => db.asUser.filter((q) => q.sql.startsWith("INSERT"));

beforeEach(() => {
  db.asUser.length = 0;
  db.admin.length = 0;
  db.note = { title: "Plan", content: "<p>x</p>", tags: [], color: "slate", images: [] };
  db.people = [
    { id: ME, display_name: "<Me>" },
    { id: YOU, display_name: "You" },
  ];
});

describe("sendNoteCopyFn", () => {
  it("reads as the sender, writes as the recipient and notifies them", async () => {
    await call();
    expect(db.asUser[0]).toMatchObject({ user: ME, args: [NOTE, ME] });
    expect(writes()).toHaveLength(1);
    expect(writes()[0].user).toBe(YOU);
    expect(writes()[0].args[2]).toBe("<p><em>Shared by &#60;Me&#62;</em></p><p>x</p>");
    expect(db.admin.at(-1)?.sql).toContain("'note_shared'");
  });

  it("writes nothing for someone else's note, an inactive recipient or yourself", async () => {
    db.note = undefined;
    await expect(call()).rejects.toThrow("not in your notebook");
    db.note = { title: "", content: "", tags: [], color: "slate", images: [] };
    db.people = [{ id: ME, display_name: "Me" }];
    await expect(call()).rejects.toThrow("no longer an active member");
    await expect(call(ME)).rejects.toThrow("other than yourself");
    expect(writes()).toHaveLength(0);
  });
});
