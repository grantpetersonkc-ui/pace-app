import { CountUp } from "../components/CountUp";
import { api } from "../api";
import { LevelBadge } from "../components/LevelBadge";
import { Card, ErrorBox, LinkRow, Screen, Spinner } from "../components/ui";
import { fmtDay, GOAL_LABEL, plural } from "../format";
import { navigate } from "../router";
import { useAsync } from "../useAsync";

export function Progress() {
  const p = useAsync(api.progress);
  const preds = useAsync(api.predictions);
  const changes = useAsync(api.changes);
  const plan = useAsync(api.plan);
  const lvl = useAsync(api.points);
  if (p.loading && !p.data) return <Screen title="Progress"><Spinner /></Screen>;
  if (p.error && !p.data) return <Screen title="Progress"><ErrorBox message={p.error} onRetry={p.reload} /></Screen>;
  const d = p.data!;
  const delta = Math.round((d.vdot - d.vdot_start) * 10) / 10;
  // past + current weeks, then the next few planned weeks as faint bars so the chart never sits empty
  const lastIdx = d.weeks.length ? d.weeks[d.weeks.length - 1].index : 0;
  const ahead = (plan.data?.weeks ?? []).filter((w) => w.index > lastIdx).slice(0, Math.max(0, 6 - d.weeks.length))
    .map((w) => ({ index: w.index, planned: w.distance, done: null as number | null, current: false, is_cutback: w.is_cutback, future: true }));
  const bars = [...d.weeks.map((w) => ({ ...w, future: false })), ...ahead];
  const max = Math.max(...bars.map((w) => Math.max(w.planned, w.done ?? 0)), 1);
  const pts = d.history.length > 1 ? d.history : [...d.history, ...d.history];
  const lo = Math.min(...pts.map((h) => h.vdot)) - 0.5, hi = Math.max(...pts.map((h) => h.vdot)) + 0.5;
  const path = pts.map((h, i) => `${i ? "L" : "M"}${(i / (pts.length - 1)) * 136 + 2} ${44 - ((h.vdot - lo) / (hi - lo)) * 40}`).join(" ");
  return (
    <Screen cap={`Since ${fmtDay(d.since, { month: "short", day: "numeric" })}`} title="Progress"
      right={<button onClick={() => navigate("/runs")} className="text-sm font-bold text-accent-text min-h-11 whitespace-nowrap">All runs ›</button>}>
      {lvl.data && (
        <button onClick={() => navigate("/levels")} className="w-full text-left rounded-[14px] bg-surface p-4 flex items-center gap-4">
          <LevelBadge index={lvl.data.level.index} colour={lvl.data.level.colour} size={56} />
          <div className="flex-1 min-w-0">
            <p className="text-xs text-muted">Level {lvl.data.level.index}</p>
            <p className="display text-[26px] leading-tight">{lvl.data.level.name}</p>
            <div className="h-2 rounded-full bg-raised overflow-hidden mt-1.5"><div className="grow-x h-full rounded-full" style={{ width: `${lvl.data.level.progress * 100}%`, background: lvl.data.level.colour }} /></div>
            <p className="text-[12px] text-muted mt-1">{lvl.data.total.toLocaleString()} pts{lvl.data.level.next ? ` · ${(lvl.data.level.next.at - lvl.data.total).toLocaleString()} to ${lvl.data.level.next.name}` : ""}</p>
          </div>
          <span className="text-muted">›</span>
        </button>
      )}
      <Card className="flex flex-wrap items-center justify-between gap-y-1">
        <div>
          <p className="text-xs text-muted">Fitness score</p>
          <p className="display text-[44px] font-black mt-1"><CountUp value={d.vdot} decimals={1} />{delta !== 0 && <span className={`text-[16px] ${delta > 0 ? "text-accent-text" : "text-thr-text"}`}> {delta > 0 ? "+" : ""}{delta}</span>}</p>
        </div>
        {d.history.length < 2 ? (
          <p className="basis-full text-[13px] text-muted leading-snug">Higher is fitter. It sets your paces and moves when a run or race shows you've improved.</p>
        ) : <svg role="img" aria-label={`Fitness from ${d.vdot_start} to ${d.vdot}`} width="140" height="48" viewBox="0 0 140 48" fill="none">
          <path className="draw" pathLength={1} d={path} stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>}
      </Card>

      <Card>
        <div className="mb-3">
          <h2 className="display text-[22px]">Weekly {d.units === "mi" ? "miles" : "km"}</h2>
          <p className="text-xs text-muted mt-0.5">{d.weeks[0]?.short ? "Week 1 was a short week; after that, never more than +10% a week" : "Never more than +10% a week"}</p>
        </div>
        {bars.length === 0 ? <p className="text-sm text-muted">Your first week starts soon.</p> : (
          <div className="grid gap-2.5 items-end h-32" style={{ gridTemplateColumns: `repeat(${Math.max(bars.length, 6)}, minmax(0, 1fr))` }}>
            {bars.map((w) => {
              const v = w.current || w.future ? w.planned : w.done ?? 0;
              return (
                <div key={w.index} className="flex flex-col items-center gap-1 h-full justify-end">
                  <span className={`text-[11px] font-semibold ${w.current ? "text-accent-text" : w.future ? "text-dim" : "text-ink/80"}`}>{Math.round(v * 10) / 10}</span>
                  {w.current ? (
                    <div className="grow-y w-full rounded-md border-2 border-dashed border-accent flex items-end overflow-hidden" style={{ height: `${Math.max(6, (w.planned / max) * 80)}%` }}>
                      <div className="w-full bg-accent" style={{ height: `${Math.min(100, ((w.done ?? 0) / Math.max(w.planned, 0.1)) * 100)}%` }} />
                    </div>
                  ) : w.future ? (
                    <div className="grow-y w-full rounded-md border border-dashed border-line" style={{ height: `${Math.max(6, (w.planned / max) * 80)}%` }} />
                  )   : <div className={`grow-y w-full rounded-md ${w.is_cutback ? "bg-raised" : "bg-[#3a3a3a]"}`} style={{ height: `${Math.max(3, ((w.done ?? 0) / max) * 80)}%` }} />}
                  <span className={`text-[11px] ${w.current ? "text-accent-text font-bold" : "text-muted"}`}>{w.current ? "Now" : `W${w.index}`}</span>
                </div>
              );
            })}
          </div>
        )}
        <p className="text-xs text-muted mt-3">{plural(d.runs, "run")} · {d.total} {d.units} logged</p>
      </Card>

      {preds.data && (
        <Card>
          <h2 className="display text-[22px] mb-2.5">If you raced today</h2>
          <div className="grid grid-cols-4 gap-2 text-center">
            {preds.data.map((x) => (
              <div key={x.distance} className={`rounded-lg py-1.5 ${plan.data?.goal === x.distance ? "bg-accent-tint" : ""}`}>
                <p className={`text-xs ${plan.data?.goal === x.distance ? "text-accent-text" : "text-muted"}`}>{GOAL_LABEL[x.distance].replace(" marathon", "")}</p>
                <p className="display text-[19px] mt-0.5 tabular">{x.time}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="!py-1">
        <LinkRow to="/runs">Run history</LinkRow>
        <LinkRow to="/recap">Last week's recap</LinkRow>
        <LinkRow to="/load">Training load</LinkRow>
        <LinkRow to="/shoes">Shoes</LinkRow>
      </Card>

      {changes.data && changes.data.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="display text-[22px]">Why your plan changed</h2>
          {changes.data.slice(0, 8).map((c, i) => (
            <div key={i} className="flex gap-3">
              <span className="w-12 shrink-0 text-xs text-muted pt-0.5">{fmtDay(c.date, { month: "short", day: "numeric" })}</span>
              <p className="text-sm leading-snug"><b>{c.what}.</b> <span className="text-ink/80">{c.reason}</span></p>
            </div>
          ))}
        </section>
      )}
    </Screen>
  );
}
