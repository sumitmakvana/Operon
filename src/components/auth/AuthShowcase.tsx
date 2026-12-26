import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, CalendarCheck, CheckCircle2, ClipboardList, Timer } from "lucide-react";
import { useReducedMotion } from "./AuthBackdrop";

const STEP_MS = 3600;

function LiveTimer({ reduced }: { reduced: boolean }) {
  const [s, setS] = useState(2 * 3600 + 14 * 60 + 9);
  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => setS((v) => v + 1), 1000);
    return () => clearInterval(id);
  }, [reduced]);
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    <span className="tabular-nums">
      {p(Math.floor(s / 3600))}:{p(Math.floor((s % 3600) / 60))}:{p(s % 60)}
    </span>
  );
}

/**
 * Left half of the sign-in screen (wide screens only). It walks through the working day Operon
 * is built around: plan, track, clear blockers, close. The step in focus changes by itself
 * (unless the visitor prefers reduced motion or is pointing at the list) and can be picked by
 * hand. The figures are illustrative.
 */
export function AuthShowcase() {
  const reduced = useReducedMotion();
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  const steps: { Icon: typeof Timer; title: string; line: string; detail: ReactNode }[] = [
    {
      Icon: ClipboardList,
      title: "Plan the work",
      line: "Start the day with a plan the team can see.",
      detail: (
        <>
          <b className="font-medium text-foreground">8h planned</b> across 5 tasks, owners assigned
        </>
      ),
    },
    {
      Icon: Timer,
      title: "Track the time",
      line: "Log time as it happens, against the plan.",
      detail: (
        <>
          Month-end reconciliation <span className="text-foreground"><LiveTimer reduced={reduced} /></span>
        </>
      ),
    },
    {
      Icon: AlertTriangle,
      title: "Clear the blockers",
      line: "Raise what is stuck while it can still be fixed.",
      detail: (
        <>
          <b className="font-medium text-foreground">Pune dispatch delay</b> raised, Finance replied in 12 min
        </>
      ),
    },
    {
      Icon: CalendarCheck,
      title: "Close the day",
      line: "End with a report that matches what happened.",
      detail: (
        <>
          <CheckCircle2 className="mr-1.5 -mt-0.5 inline h-3.5 w-3.5 text-emerald-400" />
          <b className="font-medium text-foreground">5h 42m</b> logged, end-of-day report sent
        </>
      ),
    },
  ];

  useEffect(() => {
    if (reduced || paused) return;
    const id = setTimeout(() => setActive((v) => (v + 1) % steps.length), STEP_MS);
    return () => clearTimeout(id);
  }, [active, reduced, paused, steps.length]);

  return (
    <section
      aria-labelledby="auth-pitch"
      className="relative hidden lg:flex flex-col justify-center px-12 xl:px-20 py-10 text-left"
    >
      {/* The two halves meet on a slant: the panel is cut diagonally and edged with a thin line. */}
      <div aria-hidden="true" className="absolute inset-0 bg-card/35 [clip-path:polygon(0_0,100%_0,calc(100%-72px)_100%,0_100%)]" />
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
        <defs>
          <linearGradient id="sc-edge" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8a8a8a" stopOpacity="0" />
            <stop offset="0.5" stopColor="#e0e0e0" stopOpacity="0.9" />
            <stop offset="1" stopColor="#8a8a8a" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1="100%" y1="0" x2="calc(100% - 72px)" y2="100%" stroke="url(#sc-edge)" strokeWidth="1.5" />
      </svg>
      <style>{`
        @keyframes sc-in { from { opacity: 0; transform: translateY(16px) } to { opacity: 1; transform: none } }
        @keyframes sc-bar { from { transform: scaleX(0) } to { transform: scaleX(1) } }
        @keyframes sc-detail { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }
        .sc-in { animation: sc-in .8s cubic-bezier(.2,.7,.2,1) both }
        .sc-bar { transform-origin: left; animation: sc-bar ${STEP_MS}ms linear both }
        .sc-detail { animation: sc-detail .5s ease both }
        @media (prefers-reduced-motion: reduce) { .sc-in, .sc-bar, .sc-detail { animation: none } .sc-bar { transform: none } }
      `}</style>

      {/* Construction drawing of the logo, faint and faded toward the text so it stays in the background. */}
      <img
        src="/brand/operon-blueprint-dark.svg"
        alt=""
        className="pointer-events-none absolute bottom-7 right-8 w-[600px] max-w-[calc(100%-32px)] opacity-30 [mask-image:linear-gradient(to_left,black_35%,transparent_72%)]"
      />

      <div className="relative mx-auto w-full max-w-[520px]">
        <div className="sc-in flex items-center gap-3">
          <img
            src="/brand/operon-mark-on-dark.svg"
            alt=""
            className="h-12 [@media(max-height:700px)]:h-10 w-auto"
          />
          <span className="text-[30px] [@media(max-height:700px)]:text-[26px] font-semibold tracking-[0.18em] text-foreground">OPERON</span>
        </div>

        <h2
          id="auth-pitch"
          className="sc-in mt-10 [@media(max-height:780px)]:mt-6 text-[44px] [@media(max-height:780px)]:text-[34px] font-semibold leading-[1.06] tracking-[-0.03em] text-foreground"
          style={{ animationDelay: ".12s" }}
        >
          Know what got
          <br />
          done today.
        </h2>
        <p
          className="sc-in mt-4 max-w-[46ch] text-[16px] [@media(max-height:780px)]:text-[15px] leading-relaxed text-muted-foreground [@media(max-height:680px)]:hidden"
          style={{ animationDelay: ".22s" }}
        >
          Daily execution and operations for your team, from the first plan of the morning to the last report of the
          evening.
        </p>

        <ol
          className="mt-9 [@media(max-height:780px)]:mt-6 [@media(max-height:680px)]:mt-5"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
        >
          {steps.map(({ Icon, title, line, detail }, i) => {
            const on = i === active;
            return (
              <li key={title} className="sc-in" style={{ animationDelay: `${0.34 + i * 0.1}s` }}>
                <button
                  type="button"
                  onClick={() => setActive(i)}
                  aria-current={on ? "step" : undefined}
                  className="group flex w-full items-start gap-4 py-2.5 [@media(max-height:780px)]:py-1.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 rounded-lg"
                >
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors duration-500 ${
                      on
                        ? "border-ring bg-primary/20 text-foreground"
                        : "border-white/10 bg-white/[0.03] text-muted-foreground group-hover:text-muted-foreground"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block text-[16px] font-medium transition-colors duration-500 ${
                        on ? "text-foreground" : "text-muted-foreground group-hover:text-muted-foreground"
                      }`}
                    >
                      {title}
                    </span>
                    <span
                      className={`grid transition-[grid-template-rows,opacity] duration-500 ease-out ${
                        on ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                      }`}
                    >
                      <span className="overflow-hidden">
                        <span key={active} className="sc-detail block pt-1 text-[14px] text-muted-foreground">
                          {line}
                        </span>
                        <span className="mt-2.5 block rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-[13px] text-muted-foreground">
                          {detail}
                        </span>
                        <span className="mt-2.5 block h-[3px] overflow-hidden rounded-full bg-white/[0.08]">
                          {on && !paused && !reduced && <span key={active} className="sc-bar block h-full rounded-full bg-primary" />}
                          {on && (paused || reduced) && <span className="block h-full w-full rounded-full bg-primary/60" />}
                        </span>
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
