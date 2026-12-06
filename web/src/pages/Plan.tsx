import { useEffect, useRef, useState } from "react";
import { api, type Plan as PlanT, type Week, type Workout } from "../api";
import { Card, Chip, ErrorBox, Screen, Spinner } from "../components/ui";
import { MoveSheet } from "../components/MoveSheet";
import { CATEGORY_STYLE, fmtDay, fmtDist, GOAL_LABEL, isoDate, PHASE_LABEL } from "../format";
import { navigate } from "../router";
import { useAsync } from "../useAsync";

const PHASE_COLOR: Record<string, string> = {
  base: "bg-emerald-400/15 text-emerald-300", build: "bg-sky-400/15 text-sky-300", peak: "bg-amber-400/15 text-amber-300",
  taper: "bg-fuchsia-400/15 text-fuchsia-300", maintain: "bg-teal-300/15 text-teal-200", reentry: "bg-line text-slate-300",
};

export function Plan() {
  const plan = useAsync(api.plan);
  const profile = useAsync(api.profile);
  const [moving, setMoving] = useState<{ w: Workout; week: Week } | null>(null);
  const currentRef = useRef<HTMLDivElement | null>(null);
  const today = isoDate(new Date());

  useEffect(() => {
    if (plan.data && currentRef.current) currentRef.current.scrollIntoView({ block: "start" });
  }, [plan.data?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (plan.loading && !plan.data) return <Screen title="Plan"><Spinner /></Screen>;
  if (plan.error && !plan.data) return <Screen title="Plan"><ErrorBox message={plan.error} onRetry={plan.reload} /></Screen>;
  const p = plan.data as PlanT;
  const currentIdx = p.weeks.findIndex((w) => w.start <= today && today <= addWeek(w.start));

  return (
    <Screen title={`${GOAL_LABEL[p.goal] ?? p.goal} plan`}>
      <p className="text-sm text-slate-400">
        {p.weeks.length} weeks{p.race_date ? ` · race ${fmtDay(p.race_date, { month: "short", day: "numeric" })}` : ""} · fitness {p.vdot}
      </p>
      {p.weeks.map((wk, i) => (
        <div key={wk.id} ref={i === Math.max(0, currentIdx) ? currentRef : undefined} className="scroll-mt-20">
          <Card className={i === currentIdx ? "border-accent/60" : ""}>
            <div className="flex items-center gap-2 mb-2">
              <h3 className="font-semibold">Week {wk.index}</h3>
              <Chip className={PHASE_COLOR[wk.phase] ?? "bg-line"}>{PHASE_LABEL[wk.phase] ?? wk.phase}</Chip>
              {wk.is_cutback && <Chip className="bg-line text-slate-300">Cutback</Chip>}
              <span className="ml-auto text-sm text-slate-400 tabular">{fmtDist(wk.distance, p.units)}</span>
            </div>
            <p className="text-xs text-slate-500 mb-2">{fmtDay(wk.start, { month: "short", day: "numeric" })} – {fmtDay(addWeek(wk.start), { month: "short", day: "numeric" })}</p>
            <ul className="divide-y divide-line/60">
              {wk.workouts.map((w) => (
                <li key={w.id} className="flex items-center gap-3 py-2">
                  <button className="flex-1 flex items-center gap-3 text-left min-h-11" onClick={() => navigate(`/workout/${w.id}`)}>
                    <span className="w-10 text-xs text-slate-400">{fmtDay(w.date, { weekday: "short" })}<br /><span className="text-slate-500">{fmtDay(w.date, { day: "numeric" })}</span></span>
                    <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${CATEGORY_STYLE[w.category].dot} ${w.status === "missed" ? "opacity-30" : ""}`} />
                    <span className={`flex-1 text-sm ${w.date < today ? "text-slate-400" : ""} ${w.status === "missed" ? "line-through" : ""}`}>{w.title}</span>
                    {w.status === "completed" && <span className="text-accent text-sm" aria-label="Done">✓</span>}
                    {w.status === "partial" && <span className="text-amber-300 text-sm" aria-label="Partly done">½</span>}
                    <span className="text-sm tabular text-slate-300">{w.distance.toFixed(1)}</span>
                  </button>
                  {w.category !== "race" && w.date >= today && w.status === "planned" && (
                    <button aria-label={`Move ${w.title}`} onClick={() => setMoving({ w, week: wk })}
                      className="min-h-11 min-w-11 rounded-lg text-slate-400 active:bg-panel-2 flex items-center justify-center">
                      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M8 7l-4 4 4 4M16 7l4 4-4 4M4 11h16" /></svg>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      ))}
      {moving && (
        <MoveSheet open workout={moving.w} weekStart={moving.week.start} weekWorkouts={moving.week.workouts}
          restDays={profile.data?.rest_days ?? []} onClose={() => setMoving(null)} onMoved={plan.reload} />
      )}
    </Screen>
  );
}

function addWeek(start: string): string {
  const d = new Date(start + "T12:00");
  d.setDate(d.getDate() + 6);
  return isoDate(d);
}
