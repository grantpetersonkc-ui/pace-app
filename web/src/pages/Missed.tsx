import { useState } from "react";
import { api } from "../api";
import { Button, Choice, ErrorBox, Note, Screen, Spinner } from "../components/ui";
import { fmtDay } from "../format";
import { navigate } from "../router";
import { useAsync } from "../useAsync";

export function Missed() {
  const m = useAsync(api.missed);
  const plan = useAsync(api.plan);
  const [pick, setPick] = useState<"skip" | "today">("skip");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const back = { label: "Today", to: "/" };
  if (m.loading && !m.data) return <Screen back={back}><Spinner /></Screen>;
  if (m.error) return <Screen back={back}><ErrorBox message={m.error} /></Screen>;
  if (!m.data) return <Screen back={back} title="All caught up"><p className="text-muted">No missed workouts to deal with.</p></Screen>;
  const x = m.data;
  const u = plan.data?.units ?? "mi";
  const go = async () => {
    setBusy(true);
    try {
      // the lead one moves to today if chosen; everything else is let go
      if (pick === "today") await api.runMissedToday(x.workout.id); else await api.skip(x.workout.id);
      for (const o of x.others) await api.skip(o.id);
      navigate("/", true);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <Screen back={back} cap={x.count > 1 ? "This week" : fmtDay(x.workout.date, { weekday: "long", month: "short", day: "numeric" })} title={x.count > 1 ? `You missed ${x.count} runs` : `You missed ${fmtDay(x.workout.date, { weekday: "long" })}'s run`} tabs={false}>
      <ul className="-mt-2 space-y-1.5">
        {[x.workout, ...x.others].sort((a, b) => a.date.localeCompare(b.date)).map((w) => (
          <li key={w.id} className="flex items-center gap-2.5 text-[15px]">
            <span className="w-10 text-muted text-sm">{fmtDay(w.date, { weekday: "short" })}</span>
            <span className="text-ink/90">{w.title} · {w.distance} {u}</span>
          </li>
        ))}
      </ul>
      <div className="space-y-2">
        <Choice on={pick === "skip"} onClick={() => setPick("skip")} title={x.count > 1 ? "Skip them" : "Skip it"} right={<span className="cap !text-accent-text">Best</span>}
          sub="Don't make them up. The rest of the week stays as planned." />
        <Choice on={pick === "today"} onClick={() => setPick("today")} disabled={!x.can_run_today} title={x.count > 1 ? `Run ${fmtDay(x.workout.date, { weekday: "long" })}'s ${x.workout.title.toLowerCase()} today` : "Run it today"}
          sub={x.can_run_today ? (x.count > 1 ? "The most useful one moves to today; the others are skipped." : "Do it today instead. Skip it if it puts two hard days together.") : "Today already has a workout."} />
      </div>
      <div className="rounded-[14px] bg-surface p-4 flex justify-between items-center">
        <span className="text-sm text-ink/80">{pick === "skip" ? "Your week becomes" : "Your week stays"}</span>
        <span className="display text-[24px]">{pick === "skip" ? x.week_without : x.week_planned} <span className="font-sans not-italic normal-case font-normal tracking-normal text-[14px] text-muted">of {x.week_planned} {u} planned</span></span>
      </div>
      {x.repeat_warning ? <Note tone="thr">{x.repeat_warning}</Note>
        : <p className="text-sm text-muted">One missed run is fine. Miss two or more in a week and next week repeats this week's mileage.</p>}
      {error && <p className="text-sm text-bad-text">{error}</p>}
      <Button className="w-full" loading={busy} disabled={busy} onClick={go}>{pick === "skip" ? (x.count > 1 ? "Skip them and keep going" : "Skip and keep going") : "Move to today"}</Button>
    </Screen>
  );
}
