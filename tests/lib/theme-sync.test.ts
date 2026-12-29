import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  rows: {} as Record<string, unknown>,
  saves: [] as unknown[],
  fail: false,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: (_col: string, id: string) => ({
          maybeSingle: async () =>
            db.fail
              ? { data: null, error: { message: "down" } }
              : { data: id in db.rows ? { theme: db.rows[id] } : null, error: null },
        }),
      }),
      upsert: async (row: { user_id: string; theme: unknown }) => {
        if (db.fail) return { error: { message: "down" } };
        db.rows[row.user_id] = row.theme;
        db.saves.push(row.theme);
        return { error: null };
      },
    }),
  },
}));

import { DEFAULT_THEME_PREFS, getThemePrefs, setThemePrefs } from "@/lib/theme";
import { changeTheme, startThemeSync } from "@/lib/theme-sync";

let stop = () => {};
const signIn = async (id: string) => {
  stop();
  stop = startThemeSync(id);
  await vi.advanceTimersByTimeAsync(0);
};
const mode = () => getThemePrefs().mode;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.matchMedia = (() => ({ matches: false })) as never;
  localStorage.clear();
  setThemePrefs(DEFAULT_THEME_PREFS);
  Object.assign(db, { rows: {}, saves: [], fail: false });
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe("theme saved per user", () => {
  it("gives each person their own theme in a shared browser", async () => {
    await signIn("asha");
    changeTheme({ mode: "light" });
    await vi.advanceTimersByTimeAsync(1000);
    await signIn("ravi");
    expect(mode()).toBe("dark"); // nothing saved: not Asha's
    changeTheme({ mode: "magic-blue" });
    await vi.advanceTimersByTimeAsync(1000);
    await signIn("asha");
    expect(mode()).toBe("light");
    await signIn("ravi");
    expect(mode()).toBe("magic-blue");
  });

  it("uploads once while a colour is being dragged", async () => {
    await signIn("asha");
    for (const base of ["#111111", "#222222", "#333333"]) {
      changeTheme({ mode: "custom", custom: { base, accent: "#ffffff" } });
    }
    await vi.advanceTimersByTimeAsync(1000);
    expect(db.saves).toHaveLength(1);
    expect(db.saves[0]).toMatchObject({ custom: { base: "#333333" } });
  });

  it("keeps a change that failed to save and uploads it on the next load", async () => {
    db.rows.asha = { ...DEFAULT_THEME_PREFS, mode: "classic-dark" };
    await signIn("asha");
    db.fail = true;
    changeTheme({ mode: "light" });
    await vi.advanceTimersByTimeAsync(1000);
    db.fail = false;
    await signIn("asha");
    expect(mode()).toBe("light");
    expect(db.rows.asha).toMatchObject({ mode: "light" });
  });

  it("does not let a slow load undo a choice made meanwhile", async () => {
    db.rows.asha = { ...DEFAULT_THEME_PREFS, mode: "classic-dark" };
    stop = startThemeSync("asha");
    changeTheme({ mode: "light" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(mode()).toBe("light");
  });

  it("keeps the current theme when the account cannot be read", async () => {
    setThemePrefs({ mode: "light" });
    db.fail = true;
    await signIn("asha");
    expect(mode()).toBe("light");
  });
});
