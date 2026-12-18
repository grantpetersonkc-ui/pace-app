import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type React from "react";
import type { Plan, SeriesWeek, Workout } from "../api";
import { addDays, CATEGORY_STYLE, DAYS, parseDate } from "../format";
import { Sheet } from "./ui";

const mondayOf = (iso: string) => addDays(iso, -((parseDate(iso).getDay() + 6) % 7));

/** Runna-style header: week chip with progress ring, Mon–Sun with workout dots, swipe for other weeks. */
export function WeekCalendar({ plan, series, today, selected, onSelect, left, right, runDays }: {
  plan: Plan | null; series: SeriesWeek[] | null; today: string; selected: string; onSelect: (iso: string) => void; runDays?: Set<string>;
  left?: ReactNode; right?: ReactNode;
}) {
  const [weekStart, setWeekStart] = useState(() => mondayOf(selected));
  const [anim, setAnim] = useState("");
  const [pick, setPick] = useState(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  // the orange pill slides between days instead of jumping
  const gridRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; y: number; slide: boolean } | null>(null);
  const pillWeek = useRef("");
  useLayoutEffect(() => {
    const grid = gridRef.current;
    const el = grid?.querySelector<HTMLElement>(`[data-day="${selected}"]`);
    if (!el || !grid) { setPill(null); pillWeek.current = ""; return; }
    const g = grid.getBoundingClientRect(), r = el.getBoundingClientRect();
    // slide within a week; on a new week it just appears with the new row
    setPill({ x: r.left - g.left, y: r.top - g.top, slide: pillWeek.current === weekStart });
    pillWeek.current = weekStart;
  }, [selected, weekStart]);
  // a day that just got done: its dot pops into a check
  const prevDone = useRef<Set<string> | null>(null);
  useEffect(() => {
    const m = mondayOf(selected);
    setWeekStart((cur) => { if (cur !== m) setAnim(m > cur ? "wk-next" : "wk-prev"); return m; });
  }, [selected]);

  const wk = plan?.weeks.find((w) => w.start === weekStart) ?? null;
  const sw = series?.find((s) => s.start === weekStart);
  const firstStart = plan?.weeks[0]?.start, lastStart = plan?.weeks[plan.weeks.length - 1]?.start;
  const canPrev = !!firstStart && weekStart > (firstStart < mondayOf(today) ? firstStart : mondayOf(today));
  const canNext = !!lastStart && weekStart < lastStart;
  const pct = sw && sw.planned ? Math.min(1, (sw.done ?? 0) / sw.planned) : 0;

  const go = (delta: number) => {
    if ((delta < 0 && !canPrev) || (delta > 0 && !canNext)) return;
    const ns = addDays(weekStart, 7 * delta);
    setAnim(delta > 0 ? "wk-next" : "wk-prev");
    setWeekStart(ns);
    onSelect(mondayOf(today) === ns ? today : ns);
  };
  const jump = (start: string) => {
    setAnim(start > weekStart ? "wk-next" : "wk-prev");
    setWeekStart(start); setPick(false);
    onSelect(mondayOf(today) === start ? today : start);
  };
  const down = (e: React.PointerEvent) => { swipe.current = { x: e.clientX, y: e.clientY }; };
  const up = (e: React.PointerEvent) => {
    const s = swipe.current; swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  };

  const days = Array.from({ length: 7 }, (_, i) => {
    const iso = addDays(weekStart, i);
    return { i, iso, w: wk?.workouts.find((x) => x.date === iso) ?? plan?.weeks.flatMap((x) => x.workouts).find((x) => x.date === iso) };
  });
  const doneNow = new Set(days.filter(({ iso, w }) => (w && (w.status === "completed" || w.status === "partial")) || (!w && runDays?.has(iso))).map((x) => x.iso));
  const justDone = new Set(prevDone.current ? [...doneNow].filter((x) => !prevDone.current!.has(x)) : []);
  useEffect(() => { prevDone.current = doneNow; });
  const label = wk ? `Week ${wk.index}` : firstStart && weekStart < firstStart ? "Before plan" : "This week";

  return (
    <div className="-mx-5 px-5 pt-safe bg-surface rounded-b-[22px] shadow-lg shadow-black/25">
      <div className="flex items-center justify-between pt-1.5 h-11">
        <div className="w-14 flex">{left}</div>
        <button data-tour="week" onClick={() => setPick(true)} className="flex items-center gap-2 min-h-10 px-2" aria-label={`${label}, choose a week`}>
          <Ring pct={pct} />
          <span className="display text-[20px] leading-none whitespace-nowrap">{label}</span>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="text-muted"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        <div className="w-14 flex justify-end">{right}</div>
      </div>

      <div onPointerDown={down} onPointerUp={up} onPointerCancel={() => { swipe.current = null; }} style={{ touchAction: "pan-y" }} className="pb-2 select-none">
        <div key={weekStart} ref={gridRef} data-tour="days" className={`relative grid grid-cols-7 ${anim}`}>
          {pill && (
            <span aria-hidden="true" className={`absolute left-0 top-0 h-8 w-8 rounded-full bg-accent ${pill.slide ? "transition-transform duration-300 ease-[cubic-bezier(.3,1.3,.5,1)]" : ""}`}
              style={{ transform: `translate(${pill.x}px, ${pill.y}px)` }} />
          )}
          {days.map(({ i, iso, w }) => {
            const isSel = iso === selected, isToday = iso === today;
            const done = w && (w.status === "completed" || w.status === "partial");
            return (
              <button key={iso} onClick={() => onSelect(iso)} className="no-press flex flex-col items-center gap-1 pt-0.5"
                aria-label={`${parseDate(iso).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}: ${w ? w.title : "rest"}`} aria-pressed={isSel}>
                <span className={`text-[11px] font-semibold ${isToday ? "text-accent-text" : "text-muted"}`}>{DAYS[i]}</span>
                <span data-day={iso} className={`relative h-8 w-8 rounded-full flex items-center justify-center text-[15px] font-bold tabular transition-colors duration-300
                  ${isSel ? (pill ? "text-black" : "bg-accent text-black") : isToday ? "ring-2 ring-accent text-ink" : iso < today ? "text-muted" : "text-ink"}`}>
                  {parseDate(iso).getDate()}
                </span>
                <span className="h-2 flex items-center justify-center">
                  {w ? (done ? <svg aria-hidden="true" key={justDone.has(iso) ? "new" : "old"} className={`text-good ${justDone.has(iso) ? "pop" : ""}`} width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                    : w.status === "missed" ? <span className="h-1.5 w-1.5 rounded-full bg-bad" />
                    : w.status === "skipped" ? <span className="h-1.5 w-1.5 rounded-full border border-dim" />
                    : <span className={`h-1.5 w-1.5 rounded-full ${CATEGORY_STYLE[w.category].bar}`} />)
                    : runDays?.has(iso) ? <svg aria-hidden="true" className={`text-good ${justDone.has(iso) ? "pop" : ""}`} width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg> : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <Sheet open={pick} onClose={() => setPick(false)} title="Jump to week">
        <ul className="space-y-1.5">
          {plan?.weeks.map((w) => {
            const s = series?.find((x) => x.start === w.start);
            const on = w.start === weekStart, cur = w.start === mondayOf(today);
            return (
              <li key={w.id}>
                <button onClick={() => jump(w.start)} className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-left ${on ? "bg-accent-tint border border-accent" : "bg-surface"}`}>
                  <span className={`display text-[20px] w-12 ${cur ? "text-accent-text" : ""}`}>W{w.index}</span>
                  <span className="flex-1 text-sm">
                    {parseDate(w.start).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                    <span className="text-muted"> · {w.phase}{w.is_cutback ? " · lighter" : ""}{cur ? " · this week" : ""}</span>
                  </span>
                  <span className="text-sm tabular">{s?.done != null && !s.current ? `${s.done} / ` : ""}{w.distance} {plan.units}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </div>
  );
}

function Ring({ pct }: { pct: number }) {
  const r = 11, c = 2 * Math.PI * r;
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 30 30" className="-rotate-90">
      <circle cx="15" cy="15" r={r} fill="none" stroke="var(--line)" strokeWidth="4" />
      <circle cx="15" cy="15" r={r} fill="none" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(pct, 0.02))} style={{ transition: "stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)" }} />
    </svg>
  );
}

export type { Workout };
