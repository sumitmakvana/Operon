import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

async function load() {
  vi.resetModules();
  const splash = await import("@/lib/splash");
  const { result } = renderHook(() => splash.useSplash());
  return { ...splash, result };
}
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(performance, "now").mockReturnValue(500);
  sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("full-screen loader", () => {
  it("lets the logo finish the first time in a tab, and not again", async () => {
    const first = await load();
    act(() => first.finishBoot());
    pass(900);
    expect(first.result.current.visible).toBe(true);
    pass(200);
    expect(first.result.current.visible).toBe(false);

    const second = await load();
    act(() => second.finishBoot());
    pass(150);
    expect(second.result.current.visible).toBe(false);
  });

  it("stays up without a break while one step hands over to the next", async () => {
    sessionStorage.setItem("operon_intro_seen", "1");
    const { result, finishBoot, holdSplash } = await load();
    act(() => finishBoot());
    pass(60);
    let release = () => {};
    act(() => void (release = holdSplash("Opening your workspace")));
    pass(5000);
    expect(result.current).toEqual({ visible: true, message: "Opening your workspace" });
    act(() => release());
    pass(150);
    expect(result.current.visible).toBe(false);
  });
});
