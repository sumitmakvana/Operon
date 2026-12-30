import { useEffect, useState } from "react";
import { finishBoot, useHoldSplash, useSplash } from "@/lib/splash";
import { OperonWordmark } from "./OperonLogo";

const SLOW_MS = 10_000;

/** Winding lines that run into the brain side of the logo. The origin is the centre of the screen. */
const THOUGHTS = Array.from({ length: 17 }, (_, i) => {
  const y = (i - 8) * 58;
  const bend = (i % 2 ? 1 : -1) * (70 + (i % 3) * 30);
  const end = (i - 8) * 3.6;
  return `M-1400 ${y * 1.5}C-1240 ${y * 1.5 + bend} -1120 ${y * 1.4 - bend} -980 ${y * 1.25}S-790 ${y + bend} -660 ${y * 0.9}S-470 ${y * 0.75 - bend * 0.7} -390 ${y * 0.42}S-290 ${end} -212 ${end}`;
});

/** Task bars leaving on the other side in straight lanes. Fixed arithmetic, so server and browser agree. */
const WORK = Array.from({ length: 46 }, (_, i) => {
  const lane = ((i * 7) % 23) - 11;
  const near = 1 - Math.abs(lane) / 14; // brighter and faster close to the logo
  const seconds = 3.4 + (((i % 23) * 29) % 26) / 10 + (1 - near) * 1.5;
  return {
    y: lane * 42 - 11,
    length: 46 + ((i * 53) % 170),
    // Two bars per lane, same speed, half a turn apart: they never run into each other.
    seconds,
    delay: 0.35 + (((i % 23) * 37) % 22) / 10 + (i < 23 ? 0 : seconds / 2),
    strength: 0.08 + near * 0.12 + ((i * 11) % 7) * 0.045,
  };
});
/** A few oversized bars passing close to the viewer, for depth. */
const FOREGROUND = [
  { y: -470, seconds: 3.8, delay: 1 },
  { y: 250, seconds: 3.2, delay: 2.3 },
  { y: 520, seconds: 4.4, delay: 0.5 },
];

/** The one full-screen loader. Part of the first HTML, so it is there before any script has loaded. */
export function SplashScreen() {
  const { visible, message } = useSplash();
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    setSlow(false);
    if (!visible) return;
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, [visible]);

  return (
    <div className="op-splash" data-state={visible ? "open" : "closed"} aria-hidden={!visible}>
      <noscript>
        <style>{`.op-splash{display:none}`}</style>
      </noscript>
      <svg className="op-field" viewBox="-1400 -800 2800 1600" aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          {THOUGHTS.map((d, i) => (
            <g key={d}>
              <path d={d} opacity="0.13" />
              <path
                d={d}
                className="op-thought"
                pathLength="1"
                strokeWidth="2.5"
                style={{
                  animationDelay: `${((i * 11) % 17) * 0.14}s`,
                  animationDuration: `${2 + (i % 4) * 0.35}s`,
                }}
              />
            </g>
          ))}
        </g>
        <g fill="currentColor">
          {WORK.map(({ y, length, seconds, delay, strength }, i) => (
            <g key={i} opacity={strength}>
              <path
                className="op-work"
                d={`M236 ${y}h${length}a11 11 0 0 1 0 22h${-length}Z`}
                style={{ animationDuration: `${seconds}s`, animationDelay: `${delay}s` }}
              />
            </g>
          ))}
          {FOREGROUND.map(({ y, seconds, delay }) => (
            <g key={y} opacity="0.07">
              <path
                className="op-work"
                d={`M260 ${y}h520a62 62 0 0 1 0 124h-520Z`}
                style={{ animationDuration: `${seconds}s`, animationDelay: `${delay}s` }}
              />
            </g>
          ))}
        </g>
      </svg>
      <div className="op-splash-body">
        <OperonWordmark motion="intro" className="h-auto w-[min(68vw,400px)]" />
        <div role="status" className="mt-9 min-h-16 px-6 text-center text-sm text-muted-foreground">
          {visible && (
            <p key={slow ? "slow" : message} className="op-message">
              {slow ? "This is taking longer than usual. Check your connection." : message}
            </p>
          )}
          {visible && slow && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-3 rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
            >
              Reload page
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Render in place of a screen that is not ready: keeps the full-screen loader up. */
export function FullScreenLoader({ message }: { message: string }) {
  useHoldSplash(message);
  return <div className="min-h-screen bg-background" />;
}

/** Error screens must not stay hidden behind the loader. */
export function EndSplash() {
  useEffect(finishBoot, []);
  return null;
}
