/**
 * Interface theme: which one is chosen, and putting it on <html>.
 *
 * <html data-theme> picks the surface colours and <html data-appearance> says whether they are light or dark.
 * The colours themselves live in styles.css under "Interface themes".
 * This file keeps the browser's copy; lib/theme-sync.ts saves the choice to the user's account.
 */
import { useSyncExternalStore } from "react";

export const LIGHT_THEMES = ["light", "pure-light"] as const;
export const DARK_THEMES = ["dark", "magic-blue", "classic-dark"] as const;
export type LightTheme = (typeof LIGHT_THEMES)[number];
export type DarkTheme = (typeof DARK_THEMES)[number];
export type ThemeId = LightTheme | DarkTheme | "custom";
export type ThemeMode = "system" | ThemeId;
type Appearance = "light" | "dark";

export const THEME_MODES: readonly ThemeMode[] = [
  "system",
  ...LIGHT_THEMES,
  ...DARK_THEMES,
  "custom",
];
export const THEME_LABELS: Record<ThemeMode, string> = {
  system: "System preference",
  light: "Light",
  "pure-light": "Pure Light",
  dark: "Dark",
  "magic-blue": "Magic Blue",
  "classic-dark": "Classic Dark",
  custom: "Custom",
};

export interface CustomTheme {
  base: string;
  accent: string;
}
export interface ThemePrefs {
  mode: ThemeMode;
  /** Used while the system is light, when mode is "system". */
  light: LightTheme;
  /** Used while the system is dark, when mode is "system". */
  dark: DarkTheme;
  custom: CustomTheme;
}

export const DEFAULT_THEME_PREFS: ThemePrefs = {
  mode: "dark",
  light: "light",
  dark: "dark",
  custom: { base: "#16151f", accent: "#8b7cf6" },
};

const STORAGE_KEY = "operon_theme";
const SYSTEM_DARK = "(prefers-color-scheme: dark)";
const INK = "#18181b";
const PAPER = "#f4f4f5";

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two #rrggbb colours, 1 to 21. */
export function contrast(a: string, b: string) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

const readableOn = (hex: string) => (contrast(hex, INK) >= contrast(hex, PAPER) ? INK : PAPER);

/** The parts of a custom theme that follow from the two chosen colours. */
export function deriveCustom({ base, accent }: CustomTheme) {
  return {
    appearance: (readableOn(base) === INK ? "light" : "dark") as Appearance,
    accentText: readableOn(accent),
  };
}

const oneOf = <T extends string>(list: readonly T[], value: unknown, fallback: T): T =>
  list.includes(value as T) ? (value as T) : fallback;
const hexOr = (value: unknown, fallback: string) =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;

/** Checks saved preferences; anything missing or unknown falls back to the default. */
export function normalizeThemePrefs(value: unknown): ThemePrefs {
  const saved = value as Partial<ThemePrefs> | null;
  const d = DEFAULT_THEME_PREFS;
  return {
    mode: oneOf(THEME_MODES, saved?.mode, d.mode),
    light: oneOf(LIGHT_THEMES, saved?.light, d.light),
    dark: oneOf(DARK_THEMES, saved?.dark, d.dark),
    custom: {
      base: hexOr(saved?.custom?.base, d.custom.base),
      accent: hexOr(saved?.custom?.accent, d.custom.accent),
    },
  };
}

export function resolveTheme(
  prefs: ThemePrefs,
  systemDark: boolean,
): { theme: ThemeId; appearance: Appearance } {
  const theme = prefs.mode === "system" ? (systemDark ? prefs.dark : prefs.light) : prefs.mode;
  if (theme === "custom") return { theme, appearance: deriveCustom(prefs.custom).appearance };
  return {
    theme,
    appearance: (LIGHT_THEMES as readonly string[]).includes(theme) ? "light" : "dark",
  };
}

function applyTheme(prefs: ThemePrefs) {
  const root = document.documentElement;
  const { theme, appearance } = resolveTheme(prefs, window.matchMedia(SYSTEM_DARK).matches);
  root.dataset.theme = theme;
  root.dataset.appearance = appearance;
  // Always set, so the Custom swatch in Settings shows the saved colours too.
  root.style.setProperty("--custom-base", prefs.custom.base);
  root.style.setProperty("--custom-accent", prefs.custom.accent);
  root.style.setProperty("--custom-accent-text", deriveCustom(prefs.custom).accentText);
  root.style.setProperty("--custom-text", readableOn(prefs.custom.base));
}

/**
 * Runs in <head> before the first paint, so a saved theme does not flash dark first.
 * It cannot import anything; the saved value carries the derived colours for it. applyTheme() runs again after load.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY)}));if(!p)return;var r=document.documentElement,t=p.mode;if(t==="system")t=matchMedia(${JSON.stringify(SYSTEM_DARK)}).matches?p.dark:p.light;if(${JSON.stringify([...LIGHT_THEMES, ...DARK_THEMES, "custom"])}.indexOf(t)<0)return;var c=p.custom,d=p.derived;r.dataset.theme=t;r.dataset.appearance=t==="custom"?d.appearance:${JSON.stringify(LIGHT_THEMES)}.indexOf(t)<0?"dark":"light";r.style.setProperty("--custom-base",c.base);r.style.setProperty("--custom-accent",c.accent);r.style.setProperty("--custom-accent-text",d.accentText);r.style.setProperty("--custom-text",d.text)}catch(e){}})()`;

export function parseThemePrefs(raw: string | null): ThemePrefs {
  try {
    return normalizeThemePrefs(JSON.parse(raw ?? "null"));
  } catch {
    return DEFAULT_THEME_PREFS; // unreadable value
  }
}

let current: ThemePrefs | null = null;
const listeners = new Set<() => void>();

function readPrefs(): ThemePrefs {
  if (!current) {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      // storage unavailable: use the defaults
    }
    current = parseThemePrefs(raw);
  }
  return current;
}

export const getThemePrefs = () => readPrefs();

export function setThemePrefs(change: Partial<ThemePrefs>) {
  current = { ...readPrefs(), ...change };
  const derived = { ...deriveCustom(current.custom), text: readableOn(current.custom.base) };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, derived }));
  } catch {
    // storage unavailable: the choice lasts until the page is reloaded
  }
  applyTheme(current);
  listeners.forEach((notify) => notify());
}

/** Applies the saved theme and keeps it in step with the system setting and with other tabs. */
export function startTheme() {
  const system = window.matchMedia(SYSTEM_DARK);
  const onSystemChange = () => applyTheme(readPrefs());
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY && e.key !== null) return;
    current = null;
    applyTheme(readPrefs());
    listeners.forEach((notify) => notify());
  };
  applyTheme(readPrefs());
  system.addEventListener("change", onSystemChange);
  window.addEventListener("storage", onStorage);
  return () => {
    system.removeEventListener("change", onSystemChange);
    window.removeEventListener("storage", onStorage);
  };
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};

export const useThemePrefs = () =>
  useSyncExternalStore(subscribe, readPrefs, () => DEFAULT_THEME_PREFS);
