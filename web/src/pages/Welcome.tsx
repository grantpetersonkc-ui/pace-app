import { useEffect, useRef, useState } from "react";
import type React from "react";
import { Runner } from "../components/Runner";

const SLIDE_MS = 4800;

/** Story-style intro before onboarding: tap to go on, hold to pause, swipe either way. */
export function Welcome({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const touch = useRef<{ x: number; t: number } | null>(null);
  const last = SLIDES.length - 1;

  useEffect(() => { setProgress(0); }, [i]);
  useEffect(() => {
    if (paused || i === last) return;
    let raf = 0, prev = performance.now();
    const tick = (t: number) => {
      setProgress((p) => {
        const n = p + (t - prev) / SLIDE_MS; prev = t;
        if (n >= 1) { setI((x) => Math.min(last, x + 1)); return 0; }
        return n;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [i, paused, last]);

  // iPhone Home Screen apps show the page background under the home indicator, not this layer:
  // paint it black while the intro is up so there's no light strip at the bottom
  useEffect(() => {
    const els = [document.documentElement, document.body];
    const prev = els.map((e) => e.style.backgroundColor);
    els.forEach((e) => { e.style.backgroundColor = "#000"; });
    return () => els.forEach((e, k) => { e.style.backgroundColor = prev[k]; });
  }, []);

  const go = (d: number) => setI((x) => Math.max(0, Math.min(last, x + d)));
  const down = (e: React.PointerEvent) => { touch.current = { x: e.clientX, t: Date.now() }; setPaused(true); };
  const up = (e: React.PointerEvent) => {
    setPaused(false);
    const s = touch.current; touch.current = null;
    if (!s) return;
    const dx = e.clientX - s.x, held = Date.now() - s.t > 350;
    if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
    else if (!held) go(e.clientX < window.innerWidth * 0.3 ? -1 : 1);
  };
  const S = SLIDES[i];

  return (
    <div className="fixed inset-0 bg-black text-white overflow-hidden select-none" style={{ touchAction: "pan-y" }}>
      <div aria-hidden="true" className="welcome-glow absolute -inset-1/4" style={{ background: S.glow }} key={`g${i}`} />
      {/* story progress */}
      <div className="absolute inset-x-0 top-0 z-20 pt-safe">
        <div className="flex gap-1.5 px-4 pt-3">
          {SLIDES.map((_, k) => (
            <span key={k} className="h-[3px] flex-1 rounded-full bg-white/20 overflow-hidden">
              <span className="block h-full bg-white rounded-full" style={{ width: `${k < i ? 100 : k === i ? (i === last ? 100 : progress * 100) : 0}%` }} />
            </span>
          ))}
        </div>
        <div className="flex justify-between items-center px-4 pt-3">
          <span className="display text-[15px] tracking-wider text-white/70">PACE</span>
          {i < last && <button onClick={onDone} className="no-press relative z-30 text-sm font-semibold text-white/70 min-h-10 px-2">Skip</button>}
        </div>
      </div>

      {/* tap / swipe surface */}
      <div className="absolute inset-0 z-10" onPointerDown={down} onPointerUp={up} onPointerCancel={() => { setPaused(false); touch.current = null; }} />

      <div key={i} className="relative h-full flex flex-col justify-center px-7 pt-safe pb-safe">
        <div className="welcome-art flex justify-center mb-8 min-h-[200px] items-end">{S.art}</div>
        <p className="welcome-in cap !text-[#FF5A1F]" style={{ animationDelay: "0s" }}>{S.kicker}</p>
        <h1 className="welcome-in display font-black leading-[0.9] mt-2 text-[52px]" style={{ animationDelay: ".05s" }}>{S.title}</h1>
        <p className="welcome-in text-[17px] text-white/75 leading-snug mt-4 max-w-[22rem]" style={{ animationDelay: ".15s" }}>{S.body}</p>
      </div>

      {i === last && (
        <div className="absolute inset-x-0 bottom-0 z-20 px-6 pb-safe">
          <div className="welcome-in pb-6" style={{ animationDelay: ".3s" }}>
            <button onClick={onDone} className="welcome-cta w-full min-h-[56px] rounded-xl bg-[#FF5A1F] text-black display text-[24px]">Let's build your plan</button>
          </div>
        </div>
      )}
    </div>
  );
}

const PHASES = ["#2F8CFF", "#2F8CFF", "#2F8CFF", "#2F8CFF", "#FFB020", "#FFB020", "#FFB020", "#FFB020", "#A37BFF", "#A37BFF", "#A37BFF", "#3DDC84", "#3DDC84"];
const HEIGHTS = [34, 42, 48, 36, 52, 58, 64, 46, 70, 78, 86, 54, 38];

function PaceTicker() {
  const [s, setS] = useState(645);
  useEffect(() => {
    const t0 = performance.now(); let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0 - 500) / 2200));
      setS(Math.round(645 - 47 * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="text-center">
      <p className="display font-black text-[96px] leading-none tabular text-[#FF5A1F] welcome-pulse">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</p>
      <p className="display text-[20px] text-white/60 mt-1">PER MILE</p>
    </div>
  );
}

const SLIDES: { kicker: string; title: React.ReactNode; body: string; glow: string; art: React.ReactNode }[] = [
  {
    kicker: "Welcome to", title: <>PACE<span className="block h-3 w-40 mt-3 rounded-full bg-[#FF5A1F] welcome-streak" /></>,
    body: "Your coach, your plan, your pace. Every run with a purpose.",
    glow: "radial-gradient(circle at 70% 30%, rgba(255,90,31,.35), transparent 55%)",
    art: <div className="welcome-run w-full flex justify-center" style={{ filter: "drop-shadow(0 0 22px rgba(255,90,31,.45))" }}><Runner size={250} color="#ffffff" weight={9} /></div>,
  },
  {
    kicker: "Built around you", title: "A PLAN THAT'S YOURS",
    body: "Made from your goal, your schedule and your fitness. Base, build, peak, taper: every week has a job.",
    glow: "radial-gradient(circle at 30% 30%, rgba(47,140,255,.3), transparent 55%)",
    art: (
      <div className="flex items-end gap-1.5 h-[180px] w-full max-w-[320px]">
        {HEIGHTS.map((h, k) => <span key={k} className="welcome-bar flex-1 rounded-md" style={{ height: `${h * 2}px`, background: PHASES[k], animationDelay: `${0.05 * k}s` }} />)}
      </div>
    ),
  },
  {
    kicker: "Gets faster with you", title: "WATCH YOURSELF IMPROVE",
    body: "Log your runs and Pace tunes your paces as you get fitter. No guessing, just progress.",
    glow: "radial-gradient(circle at 50% 35%, rgba(255,90,31,.4), transparent 55%)",
    art: <PaceTicker />,
  },
  {
    kicker: "Life happens", title: "YOUR PLAN BENDS. YOU DON'T BREAK.",
    body: "Move a run with a drag, ease off when you're sick, skip a missed day. Pace keeps you on track.",
    glow: "radial-gradient(circle at 70% 40%, rgba(163,123,255,.32), transparent 55%)",
    art: (
      <div className="grid grid-cols-7 gap-2.5 w-full max-w-[320px]">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, k) => (
          <div key={k} className="flex flex-col items-center gap-2">
            <span className="text-[13px] text-white/50 font-bold">{d}</span>
            <span className={`welcome-day h-11 w-11 rounded-full flex items-center justify-center ${[0, 2, 3, 5].includes(k) ? "bg-white/10" : ""}`} style={{ animationDelay: `${0.1 + k * 0.08}s` }}>
              {[0, 2, 3, 5].includes(k) && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3DDC84" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>}
            </span>
          </div>
        ))}
      </div>
    ),
  },
  {
    kicker: "Race day", title: "READY. SET. YOU'VE GOT THIS.",
    body: "Show up, follow the plan and cross that line stronger than you thought you could.",
    glow: "radial-gradient(circle at 50% 30%, rgba(255,90,31,.45), transparent 60%)",
    art: (
      <div className="relative w-full h-[180px]">
        {Array.from({ length: 22 }, (_, k) => (
          <span key={k} className="welcome-confetti absolute left-1/2 top-1/2 h-2.5 w-1.5 rounded-sm"
            style={{ ["--x" as string]: `${Math.cos(k * 1.7) * (90 + (k % 5) * 22)}px`, ["--y" as string]: `${Math.sin(k * 1.7) * (60 + (k % 4) * 18) - 30}px`, ["--r" as string]: `${k * 47}deg`,
              background: ["#FF5A1F", "#ffffff", "#FFB020", "#3DDC84"][k % 4], animationDelay: `${0.35 + (k % 6) * 0.04}s` }} />
        ))}
        <span className="welcome-tape-l absolute top-1/2 left-0 right-1/2 h-2 bg-[#FF5A1F] origin-left" />
        <span className="welcome-tape-r absolute top-1/2 left-1/2 right-0 h-2 bg-[#FF5A1F] origin-right" />
        <span className="absolute left-1/2 -translate-x-1/2 bottom-0 display text-[22px] text-white/80">FINISH</span>
      </div>
    ),
  },
];
