import { CountUp } from "../components/CountUp";
import { api } from "../api";
import { Button, Card, ErrorBox, Screen, Spinner } from "../components/ui";
import { fmtDay, PHASE_LABEL } from "../format";
import { setRecapSeen } from "../prefs";
import { navigate } from "../router";
import { useAsync } from "../useAsync";

export function Recap({ week }: { week: number | null }) {
  const r = useAsync(() => api.recap(week), [week]);
  const back = { label: "Back", to: "/progress" };
  if (r.loading && !r.data) return <Screen back={back}><Spinner /></Screen>;
  if (r.error) return <Screen back={back} title="Weekly recap"><ErrorBox message={r.error} /></Screen>;
  const d = r.data!;
  const icon = { hit: <span className="text-thr font-black">★</span>, long: <span className="text-long font-black">●</span>, pace: <span className="text-accent-text font-black">↑</span> };
  return (
    <Screen back={back} cap={`Week ${d.index} · ${fmtDay(d.first_day ?? d.start, { month: "short", day: "numeric" })}–${fmtDay(d.end ?? d.start, { day: "numeric" })}`} title="Week done" tabs={false}>
      <section className="rounded-2xl bg-accent text-black p-5 space-y-3">
        <p className="display font-black text-[84px] leading-[0.82]"><CountUp value={d.done} decimals={1} /><span className="text-[26px]"> / {d.planned} {d.units.toUpperCase()}</span></p>
        <div className="grid grid-cols-3 gap-2 text-xs font-extrabold tracking-wider uppercase">
          <div>Runs<p className="display text-[26px] tracking-normal mt-0.5">{d.completed} / {d.workouts}</p></div>
          <div>Time<p className="display text-[26px] tracking-normal mt-0.5">{d.time}</p></div>
          <div>Avg effort<p className="display text-[26px] tracking-normal mt-0.5">{d.avg_rpe ?? "–"}</p></div>
        </div>
      </section>
      {d.highlights.length > 0 && (
        <Card className="space-y-3">
          <h2 className="display text-[22px]">Highlights</h2>
          {d.highlights.map((h, i) => <p key={i} className="flex gap-2.5 text-[15px] leading-snug">{icon[h.kind]}<span>{h.text}</span></p>)}
        </Card>
      )}
      {d.next && (
        <Card className="space-y-1.5">
          <div className="flex justify-between items-baseline">
            <h2 className="display text-[22px]">Week {d.next.index} · {PHASE_LABEL[d.next.phase] ?? d.next.phase}</h2>
            <span className="text-sm text-ink/80"><b className="display text-[22px] text-ink">{d.next.distance} {d.units}</b>{d.next.after_short_week ? " · first full week" : d.next.change_pct != null ? ` · ${d.next.change_pct > 0 ? "+" : ""}${d.next.change_pct}%` : ""}</span>
          </div>
          {d.next.key.length > 0 && <p className="text-sm text-muted">{d.next.key.join(" · ")}</p>}
          {d.next.is_cutback && <p className="text-sm text-easy-text">A lighter week to absorb the training.</p>}
        </Card>
      )}
      <Button className="w-full" onClick={() => { setRecapSeen(d.index); navigate("/", true); }}>{d.next ? `Start week ${d.next.index}` : "Done"}</Button>
    </Screen>
  );
}
