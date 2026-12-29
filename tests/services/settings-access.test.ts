import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockSupabase } from "../mocks/supabase";

const sendEodEmail = vi.hoisted(() => vi.fn(async () => ({ success: true })));
vi.mock("@/services/email-dispatcher", () => ({ sendEodEmail }));

import {
  dispatchEodTestEmailFn,
  dispatchMemberEodTestEmailFn,
  dispatchMorningNudgeTestEmailFn,
} from "@/services/notif-prefs.functions";
import { teamsService, workSettingsService } from "@/services/operations";
import { assertColumnNames } from "@/lib/access.server";

beforeEach(() => {
  mockSupabase.reset();
  sendEodEmail.mockClear();
});

describe("manager-only settings", () => {
  it.each([
    ["team report", dispatchEodTestEmailFn],
    ["member check-in", dispatchMemberEodTestEmailFn],
    ["morning nudge", dispatchMorningNudgeTestEmailFn],
  ])("a member cannot send the %s test email", async (_name, send) => {
    mockSupabase.queueResponse("rpc", { data: false });
    await expect(send({ data: { targetEmail: "x@example.com" } })).rejects.toThrow(
      /managers and admins/,
    );
    expect(sendEodEmail).not.toHaveBeenCalled();
  });

  it("rejects field names that are not known settings before any SQL runs", async () => {
    const injected = { "workdays = workdays, sla_default_days": 1 } as never;
    await expect(workSettingsService.update(injected)).rejects.toThrow(/Unknown field/);
    await expect(workSettingsService.update({ id: 2 } as never)).rejects.toThrow(/Unknown field/);
    await expect(teamsService.create({ "name) SELECT (1": "x" } as never)).rejects.toThrow(
      /Unknown field/,
    );
    expect(mockSupabase.calls.ops).toHaveLength(0);
  });

  it("accepts normal column names and nothing that could change the statement", () => {
    expect(() => assertColumnNames(["task_name", "due_date"])).not.toThrow();
    for (const bad of ['a" = 1, "b', "a b", "a;", "", "A"])
      expect(() => assertColumnNames([bad])).toThrow();
  });
});
