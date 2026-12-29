/**
 * Keeps the interface theme on the user's account (user_preferences.theme), so it follows them to other
 * browsers and people sharing a browser each get their own.
 *
 * The browser keeps a copy (lib/theme.ts) because the theme has to be known before the first paint, long
 * before anyone is signed in. SYNC_KEY says whose copy that is and whether it still has to be uploaded.
 */
import { useEffect } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  DEFAULT_THEME_PREFS,
  getThemePrefs,
  normalizeThemePrefs,
  setThemePrefs,
  type ThemePrefs,
} from "@/lib/theme";

const SYNC_KEY = "operon_theme_sync";
/** A colour picker fires many changes while dragging; only the last one is uploaded. */
const SAVE_DELAY_MS = 600;

type SyncState = { owner: string | null; unsaved: boolean };

function readSync(): SyncState {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SYNC_KEY) ?? "null");
    if (typeof saved?.owner === "string")
      return { owner: saved.owner, unsaved: saved.unsaved === true };
  } catch {
    // storage unavailable or unreadable: treat the copy as nobody's
  }
  return { owner: null, unsaved: false };
}

function writeSync(state: SyncState) {
  try {
    window.localStorage.setItem(SYNC_KEY, JSON.stringify(state));
  } catch {
    // storage unavailable: the account copy is still used
  }
}

let activeUser: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
/** Goes up on every change, so an older load or save cannot overrule a newer choice. */
let revision = 0;

async function upload(userId: string) {
  const uploading = revision;
  const prefs = getThemePrefs();
  const { error } = await supabase
    .from("user_preferences")
    .upsert(
      { user_id: userId, theme: { ...prefs, custom: { ...prefs.custom } } },
      { onConflict: "user_id" },
    );
  if (activeUser !== userId || uploading !== revision) return;
  if (error) {
    // Stays marked as unsaved: the next page load tries again.
    console.error("[theme] could not save to the account:", error.message);
    toast.error("Theme changed in this browser, but it couldn't be saved to your account.", {
      id: "theme-save",
    });
    return;
  }
  writeSync({ owner: userId, unsaved: false });
}

/** Change the theme now and save it to the signed-in user's account. */
export function changeTheme(change: Partial<ThemePrefs>) {
  revision++;
  setThemePrefs(change);
  const userId = activeUser;
  if (!userId) return;
  writeSync({ owner: userId, unsaved: true });
  clearTimeout(timer);
  timer = setTimeout(() => void upload(userId), SAVE_DELAY_MS);
}

/** Start using this user's theme. Returns a function that stops it (sign-out, user switch). */
export function startThemeSync(userId: string) {
  activeUser = userId;
  const stop = () => {
    if (activeUser === userId) activeUser = null;
    clearTimeout(timer);
  };

  const { owner, unsaved } = readSync();
  if (owner === userId && unsaved) {
    // The last change never reached the account (offline, or the tab closed too soon).
    void upload(userId);
    return stop;
  }

  const loading = revision;
  void supabase
    .from("user_preferences")
    .select("theme")
    .eq("user_id", userId)
    .maybeSingle()
    .then(({ data, error }) => {
      if (error) console.error("[theme] could not load from the account:", error.message);
      if (error || activeUser !== userId || loading !== revision) return;
      if (data?.theme) setThemePrefs(normalizeThemePrefs(data.theme));
      // Nothing saved yet: do not inherit the theme of whoever used this browser before.
      else if (owner !== userId) setThemePrefs(DEFAULT_THEME_PREFS);
      writeSync({ owner: userId, unsaved: false });
    });
  return stop;
}

export function useThemeSync(userId: string | undefined) {
  useEffect(() => (userId ? startThemeSync(userId) : undefined), [userId]);
}
