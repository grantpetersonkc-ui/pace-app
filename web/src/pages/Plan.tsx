import { useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { api, type Workout } from "../api";
import { MoveSheet } from "../components/MoveSheet";
import { ErrorBox, Screen, Spinner } from "../components/ui";
import { CATEGORY_STYLE, DAYS, GOAL_LABEL, parseDate, PHASE_LABEL, PHASE_STYLE, todayStr } from "../format";
import { navigate } from "../router";
import { toast } from "../toast";
import { useAsync } from "../useAsync";


type Drag = { id: number; title: string; from: string; startX: number; startY: number; dy: number; over: string | null; active: boolean; pointer: number; hold?: number };

export function Plan() {
  const plan = useAsync(api.plan);
  const profile = useAsync(api.profile);
  const [moving, setMoving] = useState<Workout | null>(null);
  const today = todayStr();
  const currentIdx = useMemo(() => {
    const ws = plan.data?.weeks ?? [];
    const i = ws.findIndex((w) => parseDate(w.start) <= parseDate(today) && parseDate(today) < new Date(parseDate(w.start).getTime() + 7 * 864e5));
    return i >= 0 ? i : 0;
  }, [plan.data, today]);
  const [idx, setIdx] = useState<number | null>(() => {
    // a week picked on the Full plan screen
    try { const v = sessionStorage.getItem("pace-plan-week"); sessionStorage.removeItem("pace-plan-week"); return v ? Number(v) : null; } catch { return null; }
  });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [weekAnim, setWeekAnim] = useState("stagger");
  const dragRef = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const weekRef = useRef<Workout[]>([]);
  const update = (d: Drag | null) => { dragRef.current = d; setDrag(d); };
  const canDrop = (iso: string) => {
    if (iso < today) return false;
    const there = weekRef.current.find((x) => x.date === iso);
    return !there || (there.status === "planned" && there.category !== "race");
  };

  // while a drag is live, stop the page from scrolling under the finger (iOS needs a non-passive touchmove)
  useEffect(() => {
    if (!drag?.active) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    document.addEventListener("touchmove", stop, { passive: false });
    return () => document.removeEventListener("touchmove", stop);
  }, [drag?.active]);

  const dayAt = (x: number, y: number) => {
    const els = document.elementsFromPoint(x, y);
    for (const el of els) { const li = (el as HTMLElement).closest?.("[data-day]"); if (li) return li.getAttribute("data-day"); }
    return null;
  };
  const begin = (e: React.PointerEvent, w: Workout, active: boolean) => {
    const d: Drag = { id: w.id, title: w.title, from: w.date, startX: e.clientX, startY: e.clientY, dy: 0, over: w.date, active, pointer: e.pointerId };
    update(d);
    const move = (ev: PointerEvent) => {
      const cur = dragRef.current; if (!cur || ev.pointerId !== cur.pointer) return;
      const dist = Math.hypot(ev.clientX - cur.startX, ev.clientY - cur.startY);
      if (!cur.active) {
        if (cur.hold !== undefined && dist > 8) { window.clearTimeout(cur.hold); finish(); return; } // it's a scroll, not a hold
        if (cur.hold === undefined && dist > 4) { update({ ...cur, active: true }); navigator.vibrate?.(8); return; }
        return;
      }
      update({ ...cur, dy: ev.clientY - cur.startY, over: dayAt(ev.clientX, ev.clientY) ?? cur.over });
    };
    const up = (ev: PointerEvent) => {
      const cur = dragRef.current; if (!cur || ev.pointerId !== cur.pointer) return;
      if (cur.hold !== undefined) window.clearTimeout(cur.hold);
      if (cur.active) {
        suppressClick.current = true; setTimeout(() => { suppressClick.current = false; }, 50);
        if (cur.over && cur.over !== cur.from && canDrop(cur.over)) void drop(cur.id, cur.title, cur.from, cur.over);
      }
      finish();
    };
    const finish = () => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      update(null);
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    return d;
  };
  const handleStart = (e: React.PointerEvent, w: Workout) => { begin(e, w, false); };
  const holdStart = (e: React.PointerEvent, w: Workout) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const d = begin(e, w, false);
    d.hold = window.setTimeout(() => {
      const cur = dragRef.current;
      if (cur && cur.id === w.id && !cur.active) { update({ ...cur, active: true, hold: undefined }); navigator.vibrate?.(12); }
    }, 380);
    dragRef.current = d;
  };
  const drop = async (id: number, title: string, from: string, to: string) => {
    try {
      const r = await api.move(id, to, false);
      await plan.reload();
      const dayName = parseDate(to).toLocaleDateString(undefined, { weekday: "long" });
      toast({ text: `${title} moved to ${dayName}.`, warnings: r.warnings, tone: r.warnings.length ? "warn" : "ok", undo: async () => { await api.move(id, from, false); await plan.reload(); toast({ text: "Move undone." }); } });
    } catch (err) { toast({ text: (err as Error).message, tone: "warn" }); }
  };
  useEffect(() => { if (idx === null && plan.data) setIdx(currentIdx); }, [plan.data, currentIdx, idx]);

  if (plan.loading && !plan.data) return <Screen title="Training plan"><Spinner /></Screen>;
  if (plan.error && !plan.data) return <Screen title="Training plan"><ErrorBox message={plan.error} onRetry={plan.reload} /></Screen>;
  const p = plan.data!;
  const i = idx ?? currentIdx;
  const wk = p.weeks[i];
  const max = Math.max(...p.weeks.map((w) => w.distance), 1);
  const u = p.units;
  weekRef.current = wk.workouts;
  // a plan started mid-week has no workouts before its first day; don't call those days rest days
  const planBegins = p.begins ?? "";
  const days = Array.from({ length: 7 }, (_, d) => {
    const date = new Date(parseDate(wk.start).getTime() + d * 864e5);
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    return { d, iso, date, w: wk.workouts.find((x) => x.date === iso) };
  });
  const preDays = days.filter((x) => !x.w && x.iso < planBegins);
  const phases = p.weeks.reduce<{ phase: string; n: number }[]>((acc, w) => {
    if (acc.length && acc[acc.length - 1].phase === w.phase) acc[acc.length - 1].n++;
    else acc.push({ phase: w.phase, n: 1 });
    return acc;
  }, []);

  return (
    <Screen cap={`${GOAL_LABEL[p.goal]} plan · ${p.weeks.length} weeks`} title="Training plan"
      right={<button onClick={() => navigate("/plan/all")} className="text-sm font-bold text-accent-text min-h-11 whitespace-nowrap">Full plan ›</button>}>
      <section aria-label="Plan phases" className="space-y-2">
        <div className="grid gap-[3px] items-end h-12" style={{ gridTemplateColumns: `repeat(${p.weeks.length}, minmax(0, 1fr))` }}>
          {p.weeks.map((w, j) => (
            <button key={w.id} onClick={() => { setWeekAnim(j > i ? "wk-next" : j < i ? "wk-prev" : ""); setIdx(j); }} aria-label={`Week ${w.index}, ${w.distance} ${u}`}
              className={`grow-y rounded-[3px] ${PHASE_STYLE[w.phase]?.bar ?? "bg-easy"} ${j === i ? "ring-2 ring-ink ring-offset-2 ring-offset-bg" : ""} ${j !== currentIdx && j !== i ? "opacity-60" : ""}`}
              style={{ height: `${Math.max(14, (w.distance / max) * 100)}%` }} />
          ))}
        </div>
        <div className="grid gap-[3px] text-[10px] font-bold h-3.5 -mt-1" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${p.weeks.length}, minmax(0, 1fr))` }}>
          {p.weeks.map((w, j) => (
            <span key={w.id} className={`text-center whitespace-nowrap overflow-visible ${j === currentIdx ? "text-accent-text" : j === i ? "text-ink" : "text-dim"}`}>
              {j === currentIdx ? "NOW" : j === i ? `W${w.index}` : j === 0 ? "W1" : j === p.weeks.length - 1 ? (p.race_date ? "RACE" : `W${w.index}`) : ""}
            </span>
          ))}
        </div>
        <div className="grid gap-[3px] text-[11px] text-muted" style={{ gridTemplateColumns: `repeat(${p.weeks.length}, minmax(0, 1fr))` }}>
          {phases.map((ph, j) => <span key={j} style={{ gridColumn: `span ${ph.n}` }} className={`border-t-2 pt-1 truncate ${PHASE_STYLE[ph.phase]?.text ?? ""}`} >{PHASE_LABEL[ph.phase] ?? ph.phase}</span>)}
        </div>
      </section>

      <div className="flex items-center justify-between">
        <button aria-label="Previous week" disabled={i === 0} onClick={() => { setWeekAnim("wk-prev"); setIdx(i - 1); }} className="h-11 w-11 rounded-xl bg-surface flex items-center justify-center disabled:opacity-30">‹</button>
        <div className="text-center">
          <p className="display text-[24px]">Week {wk.index} · {parseDate(wk.start).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</p>
          <p className="text-xs text-muted">{wk.distance} {u} planned · {PHASE_LABEL[wk.phase] ?? wk.phase}{wk.is_cutback ? " · lighter week" : ""}</p>
        </div>
        <button aria-label="Next week" disabled={i === p.weeks.length - 1} onClick={() => { setWeekAnim("wk-next"); setIdx(i + 1); }} className="h-11 w-11 rounded-xl bg-surface flex items-center justify-center disabled:opacity-30">›</button>
      </div>

      <p className="text-xs text-dim -mb-1">Hold a workout or drag ⋮⋮ to move it.</p>
      <ul key={wk.index} className={`space-y-2 ${weekAnim}`} aria-label="Workouts this week">
        {preDays.length > 0 && (
          <li className="flex items-center gap-3 px-3 py-1.5 text-dim">
            <span className="w-10 text-center text-xs leading-tight">{DAYS[preDays[0].d]}{preDays.length > 1 ? `–${DAYS[preDays[preDays.length - 1].d]}` : ""}</span>
            <span className="text-sm">Before your plan started</span>
          </li>
        )}
        {days.filter((x) => !preDays.includes(x)).map(({ d, iso, date, w }) => {
          const draggable = !!w && w.status === "planned" && w.category !== "race" && iso >= today;
          const isDragged = drag?.id === w?.id && drag?.active;
          const target = drag?.active && drag.over === iso && drag.over !== drag.from;
          const blocked = target && !canDrop(iso);
          return (
          <li key={iso} data-day={iso} className={`rounded-xl transition-colors ${target ? (blocked ? "outline-2 outline-dashed outline-bad" : "outline-2 outline-dashed outline-accent bg-accent-tint") : ""}`}>
            {w ? (
              <div
                onPointerDown={draggable ? (e) => holdStart(e, w) : undefined}
                style={{ WebkitTouchCallout: "none", ...(isDragged ? { transform: `translateY(${drag!.dy}px) scale(1.03)`, zIndex: 30, position: "relative", pointerEvents: "none" } : {}) }}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 select-none ${isDragged ? "shadow-2xl shadow-black/60 ring-2 ring-accent bg-raised" : iso === today && w.status === "planned" ? "bg-accent-tint border border-accent" : "bg-surface"} ${drag?.active && !isDragged ? "opacity-90" : ""}`}>
                {(() => { const shown = isDragged && drag!.over ? parseDate(drag!.over) : date; return (
                <span className={`w-10 text-center text-xs leading-tight ${isDragged ? "text-accent-text" : "text-muted"}`}>{DAYS[(shown.getDay() + 6) % 7]}<br /><b className={`text-[15px] ${isDragged ? "text-accent-text" : "text-ink"}`}>{shown.getDate()}</b></span>); })()}
                <span className={`w-1 self-stretch rounded ${CATEGORY_STYLE[w.category].bar}`} />
                <button className="flex-1 text-left min-w-0" onClick={() => { if (!suppressClick.current) navigate(`/workout/${w.id}`); }}>
                  <span className={`block text-[15px] font-semibold truncate ${w.status === "skipped" ? "line-through text-dim" : ""}`}>{w.title}</span>
                  <span className="block text-xs text-muted">{w.distance} {u}{w.main_pace ? ` · ${w.main_pace.fast}–${w.main_pace.slow}` : ""}{w.moved ? " · moved" : ""}</span>
                </button>
                {w.status === "completed" || w.status === "partial" ? <span className="text-xs font-bold text-good">{w.status === "completed" ? "Done" : "Partly"}</span>
                  : w.status === "missed" ? <span className="text-xs font-bold text-bad-text">Missed</span>
                  : w.status === "skipped" ? <span className="text-xs font-bold text-dim">Skipped</span>
                  : draggable && (
                    <button aria-label={`Move ${w.title}`} onPointerDown={(e) => { e.stopPropagation(); handleStart(e, w); }}
                      onClick={() => { if (!suppressClick.current) setMoving(w); }}
                      className="h-11 w-11 -mr-1 flex items-center justify-center text-muted cursor-grab active:cursor-grabbing" style={{ touchAction: "none" }}>
                      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01" /></svg>
                    </button>
                  )}
              </div>
            ) : (
              <div className={`flex items-center gap-3 px-3 py-1.5 ${target ? "text-ink" : "text-dim"}`}>
                <span className="w-10 text-center text-xs leading-tight">{DAYS[d]}<br /><b className="text-[15px]">{date.getDate()}</b></span>
                <span className="text-sm">{target ? (blocked ? "Can't move here" : "Drop to move here") : "Rest day"}</span>
              </div>
            )}
          </li>
          );
        })}
      </ul>


      {moving && profile.data && (
        <MoveSheet workout={moving} weekStart={wk.start} weekWorkouts={wk.workouts} restDays={profile.data.rest_days}
          open onClose={() => setMoving(null)} onMoved={() => void plan.reload()} />
      )}
    </Screen>
  );
}
