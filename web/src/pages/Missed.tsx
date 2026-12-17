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
      if (pick === "skip") await api.skip(x.workout.id);
      else await api.runMissedToday(x.workout.id);
      navigate("/", true);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <Screen back={back} cap={fmtDay(x.workout.date, { weekday: "long", month: "short", day: "numeric" })} title={`You missed ${fmtDay(x.workout.date, { weekday: "long" })}'s run`} tabs={false}>
      <p className="text-[15px] text-ink/80 -mt-2">{x.workout.title} · {x.workout.distance} {u}</p>
      <div className="space-y-2">
        <Choice on={pick === "skip"} onClick={() => setPick("skip")} title="Skip it" right={<span className="cap !text-accent-text">Best</span>}
          sub="Don't make it up. The rest of the week stays as planned." />
        <Choice on={pick === "today"} onClick={() => setPick("today")} disabled={!x.can_run_today} title="Run it today"
          sub={x.can_run_today ? "Do it today instead. Skip it if it puts two hard days together." : "Today already has a workout."} />
      </div>
      <div className="rounded-[14px] bg-surface p-4 flex justify-between items-center">
        <span className="text-sm text-ink/80">This week</span>
        <span className="display text-[24px]">{pick === "skip" ? x.week_without : x.week_planned} <span className="text-[15px] text-muted">/ {x.week_planned} {u}</span></span>
      </div>
      {x.repeat_warning ? <Note tone="thr">{x.repeat_warning}</Note>
        : <p className="text-sm text-muted">One missed run is fine. Miss two or more in a week and next week repeats this week's mileage.</p>}
      {error && <p className="text-sm text-bad-text">{error}</p>}
      <Button className="w-full" disabled={busy} onClick={go}>{pick === "skip" ? "Skip and keep going" : "Move to today"}</Button>
    </Screen>
  );
}
