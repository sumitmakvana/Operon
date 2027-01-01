import { beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as Array<{ to: string[]; html: string }>);
const OWNER = vi.hoisted(() => ({ id: "owner-id", email: "Owner@example.com" }));

// The caller here is a manager; the role check itself is covered by settings-access.test.ts.
vi.mock("@/lib/access.server", () => ({ requireManager: async () => {} }));
vi.mock("@/services/email-dispatcher", () => ({
  sendEodEmail: async (mail: { to: string[]; html: string }) => {
    sent.push(mail);
    return { success: true };
  },
}));
vi.mock("@/integrations/supabase/client.server", () => {
  const builder = (table: string) => {
    const rows =
      table === "tasks" ? [{ id: "t1", task_code: "T-1", task_name: "Demo", status: "To Do" }] : [];
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "not", "ilike", "limit"]) b[m] = () => b;
    b.maybeSingle = async () => ({ data: OWNER });
    b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows }).then(ok);
    return b;
  };
  return { supabaseAdmin: { from: builder } };
});

import {
  dispatchMemberEodTestEmailFn,
  dispatchMorningNudgeTestEmailFn,
} from "@/services/notif-prefs.functions";

describe.each([
  ["EOD check-in", dispatchMemberEodTestEmailFn],
  ["morning nudge", dispatchMorningNudgeTestEmailFn],
])("test email: %s", (_name, send) => {
  beforeEach(() => {
    sent.length = 0;
    vi.stubEnv("PUSH_ACTION_SECRET", "test-secret");
  });

  it("has working buttons when it goes only to the task owner", async () => {
    await send({ data: { targetEmail: "owner@example.com" } });
    expect(sent[0].html).toContain("?token=");
  });

  it.each(["owner@example.com, someone@example.com", "owner.other@example.com", ""])(
    "never sends the owner's buttons to %j",
    async (targetEmail) => {
      await send({ data: { targetEmail } });
      expect(sent[0].html).toContain("Demo");
      expect(sent[0].html).not.toContain("/api/public/actions/");
    },
  );
});
