import { api } from "../api";
import { ErrorBox, Screen, Spinner } from "../components/ui";
import { fmtDay, GOAL_LABEL, PHASE_LABEL, PHASE_STYLE } from "../format";
import { navigate } from "../router";
import { useAsync } from "../useAsync";


export function PlanAll() {
  const plan = useAsync(api.plan);
  const series = useAsync(api.series);
  if ((plan.loading || series.loading) && !(plan.data && series.data)) return <Screen title="Full plan"><Spinner /></Screen>;
  if (plan.error || series.error) return <Screen title="Full plan"><ErrorBox message={(plan.error || series.error)!} /></Screen>;
  const p = plan.data!;
  const s = series.data!;
  const max = Math.max(...s.map((w) => w.planned), 1);
  return (
    <Screen cap={`${GOAL_LABEL[p.goal]} · ${p.weeks.length} weeks${p.race_date ? ` · race ${fmtDay(p.race_date, { month: "short", day: "numeric" })}` : ""}`} title="Full plan"
      right={<button onClick={() => navigate("/goal")} className="text-sm font-bold text-accent-text min-h-11 whitespace-nowrap">Change goal ›</button>}>
      <div className="flex flex-wrap gap-3.5 text-xs text-muted">
        {["base", "build", "peak", "taper"].map((ph) => <span key={ph} className="inline-flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${PHASE_STYLE[ph].bar}`} />{PHASE_LABEL[ph]}</span>)}
      </div>
      <ol className="space-y-1" aria-label="Weeks">
        {s.map((w) => (
          <li key={w.index}>
            <button onClick={() => { try { sessionStorage.setItem("pace-plan-week", String(w.index - 1)); } catch { /* ignore */ } navigate("/plan"); }} className={`w-full grid grid-cols-[34px_54px_minmax(0,1fr)_56px] items-center gap-2 h-8 px-2 rounded-md text-left ${w.current ? "bg-accent-tint" : ""}`}>
              <span className={`display text-[17px] ${w.current ? "text-accent-text" : ""}`}>W{w.index}</span>
              <span className="text-xs text-muted">{fmtDay(w.start, { month: "short", day: "numeric" })}</span>
              <span className={`grow-x h-3 rounded-[3px] ${PHASE_STYLE[w.phase]?.bar ?? "bg-easy"} ${w.current ? "" : "opacity-70"}`} style={{ width: `${(w.planned / max) * 100}%` }} />
              <span className="text-right display text-[17px] tabular">{w.done != null && !w.current ? `${w.done}✓` : w.planned}</span>
            </button>
          </li>
        ))}
      </ol>
      {p.race_date && <p className="display text-[18px] text-accent-text border-t border-line pt-3">Race day · {fmtDay(p.race_date, { month: "short", day: "numeric" })}</p>}
      <p className="text-xs text-muted pb-2">Past weeks show what you ran (✓); the rest show what's planned. Tap a week to open it.</p>
    </Screen>
  );
}
