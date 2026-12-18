import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ClipboardCheck, ShieldAlert, Timer, Users } from "lucide-react";

/**
 * Animated background for the signed-out screens: a neural network of drifting nodes (the "brain"
 * behind Operon) with pulses travelling along the links like work moving through a team.
 * The nodes lean toward the pointer, and floating cards show the things Operon tracks.
 * Decorative only: hidden from screen readers, ignores the pointer, and stays still when the
 * visitor prefers reduced motion.
 */

const COLORS = { node: "110,130,255", pulse: "170,185,255" };
const LINK_DISTANCE = 100;
const POINTER_REACH = 190;

type Node = { x: number; y: number; vx: number; vy: number; r: number };
type Pulse = { a: number; b: number; t: number; speed: number };

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(q.matches);
    const on = () => setReduced(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduced;
}

function NeuralCanvas({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let w = 0;
    let h = 0;
    let nodes: Node[] = [];
    const pulses: Pulse[] = [];
    const pointer = { x: -9999, y: -9999 };
    let raf = 0;
    let last = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(60, Math.min(380, Math.round((w * h) / 4200)));
      nodes = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.25,
        vy: (Math.random() - 0.5) * 0.25,
        r: 0.7 + Math.random() * 1.1,
      }));
      pulses.length = 0;
    };

    const spawnPulse = () => {
      if (pulses.length > 14 || nodes.length < 2) return;
      const a = Math.floor(Math.random() * nodes.length);
      const near = nodes
        .map((n, i) => ({ i, d: Math.hypot(n.x - nodes[a].x, n.y - nodes[a].y) }))
        .filter((o) => o.i !== a && o.d < LINK_DISTANCE);
      if (near.length === 0) return;
      const b = near[Math.floor(Math.random() * near.length)].i;
      pulses.push({ a, b, t: 0, speed: 0.012 + Math.random() * 0.012 });
    };

    const draw = (step: boolean) => {
      ctx.clearRect(0, 0, w, h);

      if (step) {
        for (const n of nodes) {
          const dx = pointer.x - n.x;
          const dy = pointer.y - n.y;
          const d = Math.hypot(dx, dy);
          if (d < POINTER_REACH && d > 1) {
            n.vx += (dx / d) * 0.012;
            n.vy += (dy / d) * 0.012;
          }
          n.vx *= 0.995;
          n.vy *= 0.995;
          n.x += n.vx;
          n.y += n.vy;
          if (n.x < -20) n.x = w + 20;
          else if (n.x > w + 20) n.x = -20;
          if (n.y < -20) n.y = h + 20;
          else if (n.y > h + 20) n.y = -20;
        }
      }

      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
          if (d < LINK_DISTANCE) {
            ctx.strokeStyle = `rgba(${COLORS.node},${(1 - d / LINK_DISTANCE) * 0.4})`;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(nodes[i].x, nodes[i].y);
            ctx.lineTo(nodes[j].x, nodes[j].y);
            ctx.stroke();
          }
        }
      }

      for (const n of nodes) {
        const near = Math.max(0, 1 - Math.hypot(pointer.x - n.x, pointer.y - n.y) / POINTER_REACH);
        ctx.fillStyle = `rgba(${COLORS.node},${0.45 + near * 0.55})`;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r + near * 2, 0, Math.PI * 2);
        ctx.fill();
        if (near > 0.05) {
          ctx.strokeStyle = `rgba(${COLORS.pulse},${near * 0.35})`;
          ctx.beginPath();
          ctx.moveTo(n.x, n.y);
          ctx.lineTo(pointer.x, pointer.y);
          ctx.stroke();
        }
      }

      for (let k = pulses.length - 1; k >= 0; k--) {
        const p = pulses[k];
        if (step) p.t += p.speed;
        const a = nodes[p.a];
        const b = nodes[p.b];
        if (p.t >= 1 || !a || !b) {
          pulses.splice(k, 1);
          continue;
        }
        const x = a.x + (b.x - a.x) * p.t;
        const y = a.y + (b.y - a.y) * p.t;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 14);
        g.addColorStop(0, `rgba(${COLORS.pulse},0.95)`);
        g.addColorStop(1, `rgba(${COLORS.pulse},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, 14, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 1000 / 40) return; // ~40 fps is plenty for a backdrop
      if (Math.random() < 0.06) spawnPulse();
      draw(true);
      last = now;
    };

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      pointer.x = e.clientX - r.left;
      pointer.y = e.clientY - r.top;
    };
    const onLeave = () => {
      pointer.x = pointer.y = -9999;
    };
    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduced) raf = requestAnimationFrame(loop);
    };

    resize();
    window.addEventListener("resize", resize);
    if (reduced) {
      draw(false);
    } else {
      window.addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("pointerleave", onLeave);
      document.addEventListener("visibilitychange", onVisibility);
      raf = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reduced]);

  return <canvas ref={ref} className="absolute inset-0 h-full w-full" />;
}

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

// Kept to the outer edges so they never sit behind the sign-in card.
const CARDS = [
  { pos: "left-[4%] top-[14%]", delay: "0s", Icon: Timer, tone: "text-[#9B97FF]" },
  { pos: "right-[4%] top-[20%]", delay: "1.4s", Icon: CheckCircle2, tone: "text-[#6EE7A8]" },
  { pos: "left-[3%] top-[46%]", delay: "4.2s", Icon: Users, tone: "text-[#6EC7FF]" },
  { pos: "left-[6%] bottom-[18%]", delay: "2.8s", Icon: ShieldAlert, tone: "text-[#FFB86B]" },
  { pos: "right-[4%] bottom-[16%]", delay: "0.7s", Icon: ClipboardCheck, tone: "text-[#9B97FF]" },
] as const;

export function AuthBackdrop() {
  const reduced = useReducedMotion();
  const labels = [
    <>
      Timer running · <LiveTimer reduced={reduced} />
    </>,
    "Task completed · on time",
    "Team capacity · 86%",
    "Blocker cleared",
    "End-of-day report sent",
  ];
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
      <style>{`
        @keyframes auth-aurora { 0%,100% { transform: translate3d(0,0,0) scale(1) } 50% { transform: translate3d(3%,-4%,0) scale(1.08) } }
        @keyframes auth-float { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-10px) } }
        @keyframes auth-card { 0% { opacity: 0; transform: translateY(14px) scale(.96) } 12%,82% { opacity: 1; transform: translateY(0) scale(1) } 100% { opacity: 0; transform: translateY(-10px) scale(.98) } }
        .auth-card { opacity: 0; animation: auth-card 9s ease-in-out infinite }
        .auth-card-inner { animation: auth-float 6s ease-in-out infinite }
        .auth-aurora { animation: auth-aurora 16s ease-in-out infinite }
        @media (prefers-reduced-motion: reduce) {
          .auth-aurora, .auth-card-inner { animation: none }
          .auth-card { animation: none; opacity: .85 }
        }
      `}</style>
      <div className="auth-aurora absolute -top-40 left-1/2 h-[520px] w-[760px] -translate-x-1/2 rounded-full bg-[#2F4BD8]/25 blur-[130px]" />
      <div className="auth-aurora absolute -bottom-52 right-[-10%] h-[420px] w-[560px] rounded-full bg-[#7C78F5]/12 blur-[120px]" style={{ animationDelay: "-8s" }} />
      <NeuralCanvas reduced={reduced} />
      <div className="hidden xl:block">
        {CARDS.map(({ pos, delay, Icon, tone }, i) => (
          <div key={i} className={`auth-card absolute ${pos}`} style={{ animationDelay: delay }}>
            <div
              className="auth-card-inner flex items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-[13px] text-[#C9CBD1] shadow-lg shadow-black/30 backdrop-blur-md"
              style={{ animationDelay: delay }}
            >
              <Icon className={`h-4 w-4 ${tone}`} />
              <span>{labels[i]}</span>
            </div>
          </div>
        ))}
      </div>
      {/* Keeps the form readable over the busiest part of the network. */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(8,10,16,0.55)_0%,rgba(8,10,16,0.12)_42%,transparent_70%)]" />
    </div>
  );
}
