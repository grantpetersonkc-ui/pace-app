import { api } from "../api";
import { Card, ErrorBox, Screen, Spinner } from "../components/ui";
import { useAsync } from "../useAsync";

export function Load() {
  const l = useAsync(api.load);
  const back = { label: "Back", to: "/" };
  if (l.loading && !l.data) return <Screen back={back}><Spinner /></Screen>;
  if (l.error) return <Screen back={back} title="Training load"><ErrorBox message={l.error} /></Screen>;
  const d = l.data!;
  const pos = d.ratio ? Math.min(100, Math.max(0, ((d.ratio - 0.6) / 1.0) * 100)) : 50;
  const max = Math.max(...d.series.map((s) => Math.max(s.planned, s.done ?? 0)), 1);
  const zoneText = { low: "Lighter than usual", safe: "In the safe range", high: "A big jump: take care" };
  return (
    <Screen back={back} title="Training load" cap="This week vs your last 4 weeks" tabs={false}>
      <Card className="space-y-3">
        <div className="flex justify-between items-end">
          <div>
            {d.ratio != null ? <p className="display text-[48px] font-black">{d.ratio}</p> : <p className="display text-[28px] mt-2">Building history</p>}
            {d.ratio == null && <p className="text-sm text-muted">The ratio appears after a couple of weeks of logged runs.</p>}
            {d.zone && <p className={`text-sm font-bold ${d.zone === "safe" ? "text-accent-text" : d.zone === "high" ? "text-bad-text" : "text-easy-text"}`}>{zoneText[d.zone]}</p>}
          </div>
          <p className="text-xs text-muted text-right">{d.this_week} {d.units} planned{d.average ? <><br />vs {d.average} {d.units} average</> : null}</p>
        </div>
        <div className="relative h-3.5 rounded-full overflow-hidden flex" role="img" aria-label={`Scale 0.6 to 1.6; safe 0.8 to 1.3; this week ${d.ratio}`}>
          <div className="bg-easy/40" style={{ width: "20%" }} /><div className="bg-accent/40" style={{ width: "50%" }} /><div className="bg-bad/40" style={{ width: "30%" }} />
          {d.ratio != null && <span className="absolute -top-1 h-[22px] w-1 rounded bg-ink" style={{ left: `calc(${pos}% - 2px)` }} />}
        </div>
        <div className="flex justify-between text-[11px] text-muted"><span>0.6 detraining</span><span>0.8–1.3 safe</span><span>1.6 risky</span></div>
      </Card>
      <Card>
        <h2 className="display text-[22px] mb-3">Recent weeks</h2>
        <div className="grid gap-2 items-end h-24" style={{ gridTemplateColumns: `repeat(${Math.max(d.series.length, 5)}, minmax(0, 1fr))` }}>
          {d.series.map((s) => {
            const v = s.current ? s.planned : s.done ?? s.planned;
            return <div key={s.index} className={`rounded-[5px] ${s.current ? "border-2 border-dashed border-accent" : "bg-[#3a3a3a]"}`} style={{ height: `${Math.max(4, (v / max) * 100)}%` }} />;
          })}
        </div>
        <div className="grid gap-2 text-center text-[11px] text-muted mt-1.5" style={{ gridTemplateColumns: `repeat(${Math.max(d.series.length, 5)}, minmax(0, 1fr))` }}>
          {d.series.map((s) => <span key={s.index} className={s.current ? "text-accent-text font-bold" : ""}>{s.current ? s.planned : s.done ?? s.planned}</span>)}
        </div>
      </Card>
      <section className="space-y-2.5">
        <h2 className="display text-[22px]">Guardrails</h2>
        {d.checks.map((c, i) => (
          <p key={i} className={`flex gap-2.5 text-sm leading-snug ${c.ok ? "" : "text-bad-text"}`}>
            <span className={`font-black ${c.ok ? "text-good" : "text-bad"}`}>{c.ok ? "✓" : "!"}</span>{c.text}
          </p>
        ))}
      </section>
    </Screen>
  );
}
