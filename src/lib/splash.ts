/**
 * Decides when the full-screen loader is shown. There is one loader for the whole app (rendered in the root
 * document), and each step of starting up "holds" it. That way it runs once from the first paint until the app
 * is usable, instead of restarting at every step.
 */
import { useEffect, useSyncExternalStore } from "react";

export type SplashState = { visible: boolean; message: string };

const BOOT = Symbol("boot");
const BOOT_MESSAGE = "Starting your workspace";
/** One step often ends just before the next begins: wait this long before hiding. */
const HANDOVER_MS = 120;
/** The first time in a browser tab, let the logo finish. After that, never keep anyone waiting. */
const FIRST_RUN_MS = 1500;
const SEEN_KEY = "operon_intro_seen";

const INITIAL: SplashState = { visible: true, message: BOOT_MESSAGE };
let state = INITIAL;
let bootDone = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const holds = new Map<symbol, string>([[BOOT, BOOT_MESSAGE]]);
const listeners = new Set<() => void>();

function set(next: SplashState) {
  if (next.visible === state.visible && next.message === state.message) return;
  state = next;
  listeners.forEach((l) => l());
}

function introTimeLeft(): number {
  if (bootDone) return 0;
  try {
    if (window.sessionStorage.getItem(SEEN_KEY)) return 0;
  } catch {
    return 0; // storage unavailable: do not add a wait on every load
  }
  return Math.max(0, FIRST_RUN_MS - performance.now());
}

function update() {
  clearTimeout(timer);
  const message = [...holds.values()].pop();
  if (message !== undefined) {
    set({ visible: true, message });
    return;
  }
  timer = setTimeout(
    () => {
      bootDone = true;
      try {
        window.sessionStorage.setItem(SEEN_KEY, "1");
      } catch {
        // storage unavailable: nothing to remember
      }
      set({ ...state, visible: false });
    },
    Math.max(HANDOVER_MS, introTimeLeft()),
  );
}

/** Keep the loader up until the returned function is called. */
export function holdSplash(message: string): () => void {
  const key = Symbol(message);
  holds.set(key, message);
  update();
  return () => {
    if (holds.delete(key)) update();
  };
}

/** The app has started (or failed with a message people must be able to read). */
export function finishBoot() {
  if (holds.delete(BOOT)) update();
}

export function useSplash(): SplashState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => INITIAL,
  );
}

/** Render while a whole screen is not ready yet. */
export function useHoldSplash(message: string) {
  useEffect(() => holdSplash(message), [message]);
}
