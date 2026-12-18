import { useEffect, useLayoutEffect, useState } from "react";

export type TourStep = { target: string; title: string; body: string };

/** Spotlights one part of the screen at a time with a short explanation. Steps whose target isn't on screen are skipped. */
export function Tour({ steps, onClose }: { steps: TourStep[]; onClose: () => void }) {
  const live = steps.filter((s) => document.querySelector(`[data-tour="${s.target}"]`));
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const step = live[i];
  const next = () => (i < live.length - 1 ? setI(i + 1) : onClose());

  useLayoutEffect(() => {
    if (!step) return;
    const el = document.querySelector(`[data-tour="${step.target}"]`) as HTMLElement | null;
    if (!el) return;
    const r0 = el.getBoundingClientRect();
    if (r0.top < 0 || r0.bottom > window.innerHeight - 70) el.scrollIntoView({ block: "center" });
    const measure = () => setRect(el.getBoundingClientRect());
    measure();
    const t = window.setTimeout(measure, 350);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { window.clearTimeout(t); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [step]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") next();
      if (e.key === "ArrowLeft") setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  useEffect(() => { if (!live.length) onClose(); }, [live.length, onClose]);
  if (!step || !rect) return null;

  const pad = 6;
  const box = { top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 };
  const below = box.top + box.height + 190 < window.innerHeight || box.top < 220;
  const cardTop = below ? box.top + box.height + 12 : undefined;
  const cardBottom = below ? undefined : window.innerHeight - box.top + 12;

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={`Tour: ${step.title}`}>
      <button aria-label="Next" className="no-press absolute inset-0 cursor-default" onClick={next} />
      <div aria-hidden="true" className="absolute rounded-2xl ring-2 ring-accent pointer-events-none transition-all duration-300 ease-[cubic-bezier(.2,.8,.2,1)]"
        style={{ ...box, boxShadow: "0 0 0 9999px rgba(0,0,0,.74)" }} />
      <div key={i} className="absolute inset-x-4 mx-auto max-w-sm rounded-2xl bg-raised border border-line shadow-2xl shadow-black/60 p-4 pg-fade"
        style={{ top: cardTop, bottom: cardBottom }}>
        <p className="cap !text-accent-text">{i + 1} of {live.length}</p>
        <h2 className="display text-[22px] mt-1">{step.title}</h2>
        <p className="text-[14px] text-ink/85 leading-snug mt-1">{step.body}</p>
        <div className="flex items-center gap-2 mt-3.5">
          <div className="flex gap-1.5 flex-1" aria-hidden="true">
            {live.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all duration-300 ${k === i ? "w-5 bg-accent" : "w-1.5 bg-line"}`} />)}
          </div>
          <button onClick={onClose} className="text-sm font-semibold text-muted min-h-10 px-2">Skip</button>
          {i > 0 && <button onClick={() => setI(i - 1)} className="text-sm font-semibold min-h-10 px-3 rounded-lg bg-surface">Back</button>}
          <button onClick={next} className="text-sm font-bold min-h-10 px-4 rounded-lg bg-accent text-black">{i < live.length - 1 ? "Next" : "Done"}</button>
        </div>
      </div>
    </div>
  );
}

export const TODAY_TOUR: TourStep[] = [
  { target: "days", title: "Your week at a glance", body: "Each dot is a run: blue easy, amber workout, purple long. Tap a day to see it, or swipe for other weeks." },
  { target: "week", title: "Jump around your plan", body: "Tap the week to jump to any week. The ring fills as you log miles." },
  { target: "today", title: "Today", body: "What to run today, how far and the pace to aim for, or a rest day. On run days, tap View workout for the step-by-step." },
  { target: "log", title: "Log your runs", body: "Finished a run? Tap + to log it, typed in or from a screenshot. Pace matches it to your plan and tunes your paces." },
  { target: "upcoming", title: "What's next", body: "Your next few runs, so you can plan your week." },
  { target: "tab-plan", title: "Move things around", body: "On Plan, hold a workout or drag ⋮⋮ to move it to another day. Pace warns you if it stacks hard days." },
  { target: "tab-progress", title: "Watch yourself improve", body: "Your fitness score, weekly miles and race predictions, updated as you run." },
  { target: "tab-settings", title: "Life happens", body: "Change your goal or schedule here. Sick or travelling? Open any workout and tap Not feeling 100% to ease off." },
];
