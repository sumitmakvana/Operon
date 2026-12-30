import { useId, type CSSProperties, type SVGProps } from "react";
import { cn } from "@/lib/utils";

/**
 * The Operon mark: folds of thought on the left, bars of work on the right. Drawn with currentColor, so it
 * follows the theme. The source files are in public/brand.
 *
 * motion="intro" assembles it once, then keeps the bars working; "loop" only keeps them working.
 * The keyframes are in styles.css under "Operon logo motion".
 */
type Motion = "intro" | "loop";
/** Position in the sequence; the keyframe delays are based on it. */
export const step = (i: number) => ({ "--op-i": i }) as CSSProperties;

const FOLDS = ["M46 27C38 17 23 20 23 33", "M3 49C14 40 31 43 33 57", "M46 69C36 63 24 67 23 79"];
const BARS = [
  "M51 4H68a9 9 0 0 1 0 18H51Z",
  "M51 26.7H84a9 9 0 0 1 0 18H51Z",
  "M51 49.3H71a9 9 0 0 1 0 18H51Z",
  "M51 72H65a9 9 0 0 1 0 18H51Z",
];
const O = "M30 0a30 30 0 1 1 0 60a30 30 0 1 1 0-60ZM30 13a17 17 0 1 0 0 34a17 17 0 1 0 0-34Z";
/** "peron": the mark itself is the O. */
const LETTERS: { x: number; d: string; stem?: string }[] = [
  { x: 70, d: O, stem: "M0 0H13V84H0Z" },
  {
    x: 139,
    d: "M60 30V36H14.1A17 17 0 0 0 42 42L51.2 51.2A30 30 0 1 1 60 30ZM45.9 24A17 17 0 0 0 14.1 24Z",
  },
  { x: 208, d: "M0 60V0H13V9C17 3 23 0 32 0V13C20 13 13 20 13 31V60Z" },
  { x: 248, d: O },
  {
    x: 317,
    d: "M0 0H13V8C17 3 23 0 31 0C47 0 56 10 56 27V60H43V28C43 18 37 13 29 13C19 13 13 20 13 31V60H0Z",
  },
];

function MarkShapes() {
  const mask = `operon-folds-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <>
      <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="96" height="96">
        <rect width="96" height="96" fill="#fff" />
        {FOLDS.map((d, i) => (
          <path
            key={d}
            d={d}
            className="op-fold"
            style={step(i)}
            pathLength="1"
            fill="none"
            stroke="#000"
            strokeWidth="6"
            strokeLinecap="round"
          />
        ))}
      </mask>
      <path
        className="op-brain"
        mask={`url(#${mask})`}
        d="M45 5A13 13 0 0 0 22 11A14 14 0 0 0 9 31A15 15 0 0 0 7 58A15 15 0 0 0 19 80A15 15 0 0 0 45 89Z"
      />
      {BARS.map((d, i) => (
        <path key={d} className="op-bar" style={step(i)} d={d} />
      ))}
      <circle className="op-dot" cx="89" cy="58.3" r="6.5" />
    </>
  );
}

type LogoProps = Omit<SVGProps<SVGSVGElement>, "children"> & { motion?: Motion; label?: string };

/** Symbol only. Decorative unless `label` is given. */
export function OperonMark({ motion, label, className, ...props }: LogoProps) {
  return (
    <svg
      viewBox="0 0 96 96"
      fill="currentColor"
      className={cn("shrink-0", motion && `op-${motion}`, className)}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      {...props}
    >
      <MarkShapes />
    </svg>
  );
}

/** Symbol and name in one: it reads "Operon", so do not write the name next to it. */
export function OperonWordmark({ motion, label = "Operon", className, ...props }: LogoProps) {
  return (
    <svg
      viewBox="-2 -4 381 90"
      fill="currentColor"
      role="img"
      aria-label={label}
      className={cn("shrink-0", motion && `op-${motion}`, className)}
      {...props}
    >
      <g transform="translate(-1 -3) scale(.685)">
        <MarkShapes />
      </g>
      <g transform="translate(4 0)">
        {LETTERS.map(({ x, d, stem }, i) => (
          <g key={x} className="op-letter" style={step(i)}>
            {stem && <path transform={`translate(${x} 0)`} d={stem} />}
            <path fillRule="evenodd" transform={`translate(${x} 0)`} d={d} />
          </g>
        ))}
      </g>
    </svg>
  );
}
