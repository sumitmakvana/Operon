import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_THEME_PREFS,
  parseThemePrefs,
  resolveTheme,
  setThemePrefs,
  startTheme,
  THEME_BOOT_SCRIPT,
  THEME_MODES,
} from "@/lib/theme";

const root = document.documentElement;
let systemDark = false;
const snapshot = () => [root.dataset.theme, root.dataset.appearance, root.style.cssText];
const clearRoot = () => {
  delete root.dataset.theme;
  delete root.dataset.appearance;
  root.style.cssText = "";
};

beforeEach(() => {
  localStorage.clear();
  clearRoot();
  window.matchMedia = (() => ({
    matches: systemDark,
    addEventListener() {},
    removeEventListener() {},
  })) as never;
});

describe("interface theme", () => {
  it("falls back to dark for missing, broken or unknown saved values", () => {
    for (const raw of [
      null,
      "{oops",
      "null",
      '{"mode":"neon","light":"dark","custom":{"base":"red;}"}}',
    ]) {
      expect(parseThemePrefs(raw)).toEqual(DEFAULT_THEME_PREFS);
    }
  });

  it("follows the system with the theme chosen for each side", () => {
    const prefs = {
      ...DEFAULT_THEME_PREFS,
      mode: "system",
      light: "pure-light",
      dark: "magic-blue",
    } as const;
    expect(resolveTheme(prefs, false)).toEqual({ theme: "pure-light", appearance: "light" });
    expect(resolveTheme(prefs, true)).toEqual({ theme: "magic-blue", appearance: "dark" });
  });

  it("treats a custom theme as light or dark by its background", () => {
    const custom = (base: string) => ({
      ...DEFAULT_THEME_PREFS,
      mode: "custom" as const,
      custom: { base, accent: "#5e6ad2" },
    });
    expect(resolveTheme(custom("#fff8e7"), true).appearance).toBe("light");
    expect(resolveTheme(custom("#101522"), false).appearance).toBe("dark");
  });

  it("paints the same thing before load (boot script) as after it, for every choice", () => {
    for (systemDark of [false, true]) {
      for (const mode of THEME_MODES) {
        setThemePrefs({
          mode,
          light: "pure-light",
          dark: "classic-dark",
          custom: { base: "#fff8e7", accent: "#223366" },
        });
        const applied = snapshot();
        clearRoot();
        new Function(THEME_BOOT_SCRIPT)();
        expect(snapshot()).toEqual(applied);
      }
    }
  });

  it("picks up a change made in another tab", () => {
    const stop = startTheme();
    localStorage.setItem("operon_theme", JSON.stringify({ mode: "light" }));
    window.dispatchEvent(new StorageEvent("storage", { key: "operon_theme" }));
    expect(root.dataset.theme).toBe("light");
    stop();
  });
});
