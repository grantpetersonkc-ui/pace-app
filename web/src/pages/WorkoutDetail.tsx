import { useState } from "react";
import { api, type LogResult } from "../api";
import { LogRunSheet } from "../components/LogRunSheet";
import { ResultCard } from "./Home";
import { Button, Card, Chip, ErrorBox, Screen, Spinner } from "../components/ui";
import { Steps } from "../components/Steps";
import { MoveSheet } from "../components/MoveSheet";
import { addDays, CATEGORY_STYLE, STATUS_LABEL, fmtDay, fmtDist, isoDate, weekday, ZONE_STYLE } from "../format";
import { back } from "../router";
import { useAsync } from "../useAsync";

export function WorkoutDetail({ id }: { id: number }) {
  const w = useAsync(() => api.workout(id), [id]);
  const plan = useAsync(api.plan);
  const profile = useAsync(api.profile);
  const [moveOpen, setMoveOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [result, setResult] = useState<LogResult | null>(null);
  const backBtn = <button onClick={() => back("/plan")} className="text-accent min-h-11 pr-3">‹ Back</button>;

  if (w.loading && !w.data) return <Screen title="Workout" left={backBtn}><Spinner /></Screen>;
  if (w.error && !w.data) return <Screen title="Workout" left={backBtn}><ErrorBox message={w.error} onRetry={w.reload} /></Screen>;
  const d = w.data!;
  const units = plan.data?.units ?? profile.data?.units ?? "mi";
  const style = CATEGORY_STYLE[d.category];
  const weekStart = addDays(d.date, -weekday(d.date));
  const week = plan.data?.weeks.find((wk) => wk.start === weekStart);
  const canMove = d.category !== "race" && d.date >= isoDate(new Date()) && !!week && d.status === "planned";
  const canLog = d.category !== "race" && !d.run && d.date <= isoDate(new Date());

  return (
    <Screen title={fmtDay(d.date, { weekday: "long", month: "short", day: "numeric" })} left={backBtn}>
      <Card>
        <div className="flex gap-2 mb-2">
          <Chip className={style.chip}>{style.label}</Chip>
          {d.moved && <Chip className="bg-line text-slate-300">Moved</Chip>}
          {d.status !== "planned" && <Chip className={d.status === "missed" ? "bg-line text-slate-400" : "bg-accent/15 text-accent"}>{STATUS_LABEL[d.status] ?? d.status}</Chip>}
        </div>
        <h2 className="text-2xl font-bold">{d.title}</h2>
        <div className="grid grid-cols-3 gap-2 mt-4 text-center">
          <Stat label="Distance" value={fmtDist(d.distance, units, 2)} />
          <Stat label="Est. time" value={d.duration} />
          <Stat label="Pace" value={d.main_pace ? `${d.main_pace.fast}–${d.main_pace.slow}` : "Effort"}
            className={d.main_pace ? ZONE_STYLE[d.main_pace.zone] : ""} />
        </div>
        {d.description && <p className="text-sm text-slate-300 mt-4">{d.description}</p>}
      </Card>
      {result && <ResultCard result={result} onClose={() => setResult(null)} />}
      {d.run && (
        <Card>
          <h3 className="font-semibold mb-2">Your run</h3>
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat label="Distance" value={fmtDist(d.run.distance, units, 2)} />
            <Stat label="Time" value={d.run.duration} />
            <Stat label="Pace" value={d.run.pace ?? "–"} />
          </div>
          <p className="text-xs text-slate-500 mt-2">
            {[d.run.avg_hr ? `${Math.round(d.run.avg_hr)} bpm` : null, d.run.rpe ? `RPE ${d.run.rpe}` : null, d.run.feel,
              d.run.hit === true ? "on target" : d.run.hit === false ? "off target" : null].filter(Boolean).join(" · ")}
          </p>
        </Card>
      )}
      {canLog && <Button className="w-full" onClick={() => setLogOpen(true)}>Log this run</Button>}
      {d.steps && (
        <Card>
          <h3 className="font-semibold mb-1">Steps</h3>
          <Steps steps={d.steps} units={units} />
        </Card>
      )}
      {canMove && <Button kind="secondary" className="w-full" onClick={() => setMoveOpen(true)}>Move to another day</Button>}
      {week && (
        <MoveSheet open={moveOpen} workout={d} weekStart={week.start} weekWorkouts={week.workouts}
          restDays={profile.data?.rest_days ?? []} onClose={() => setMoveOpen(false)}
          onMoved={() => { void w.reload(); void plan.reload(); }} />
      )}
      <LogRunSheet open={logOpen} onClose={() => setLogOpen(false)} units={units} defaultDate={d.date} onLogged={setResult} />
    </Screen>
  );
}

function Stat({ label, value, className = "" }: { label: string; value: string; className?: string }) {
  return (
    <div className="rounded-xl bg-panel-2 py-2">
      <div className={`font-semibold tabular ${className}`}>{value}</div>
      <div className="text-[11px] text-slate-500">{label}</div>
    </div>
  );
}
