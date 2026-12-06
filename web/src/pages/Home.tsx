import { useState } from "react";
import { api, type Feel, type LogResult, type Run, type Today, type Workout } from "../api";
import { Button, Card, Chip, ErrorBox, Screen, Segmented, Spinner } from "../components/ui";
import { FEELS, LogRunSheet, RpePicker } from "../components/LogRunSheet";
import { Steps } from "../components/Steps";
import { addDays, CATEGORY_STYLE, STATUS_LABEL, DAYS, fmtDay, fmtDist, GOAL_LABEL, PHASE_LABEL, weekday, ZONE_STYLE } from "../format";
import { navigate } from "../router";
import { useAsync } from "../useAsync";

function WorkoutSummary({ w, units, big }: { w: Workout; units: Today["units"]; big?: boolean }) {
  const style = CATEGORY_STYLE[w.category];
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Chip className={style.chip}>{style.label}</Chip>
        {w.moved && <Chip className="bg-line text-slate-300">Moved</Chip>}
      </div>
      <h2 className={`${big ? "text-2xl" : "text-lg"} font-bold leading-tight`}>{w.title}</h2>
      <div className="flex items-baseline gap-4 tabular">
        <span className="text-xl font-semibold">{fmtDist(w.distance, units, 1)}</span>
        <span className="text-slate-400">~{w.duration}</span>
        {w.main_pace && (
          <span className={`${ZONE_STYLE[w.main_pace.zone]} ml-auto`}>
            {w.main_pace.fast}–{w.main_pace.slow}<span className="text-xs text-slate-500">/{units}</span>
          </span>
        )}
      </div>
    </div>
  );
}

export function ResultCard({ result, onClose }: { result: LogResult; onClose: () => void }) {
  return (
    <Card className="border-accent/50">
      <div className="flex items-start gap-2">
        <div className="flex-1 space-y-1">
          <p className="font-semibold">{result.message}</p>
          {result.decision && <p className="text-sm text-slate-300">{result.decision.reason}</p>}
        </div>
        <button onClick={onClose} aria-label="Dismiss" className="text-slate-500 min-h-11 min-w-11">✕</button>
      </div>
    </Card>
  );
}

function CheckIn({ run, units }: { run: Run; units: Today["units"] }) {
  const [rpe, setRpe] = useState<number | null>(null);
  const [feel, setFeel] = useState<Feel | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await api.checkin(run.id, rpe!, feel!); } finally { setBusy(false); }
  };
  return (
    <Card>
      <p className="text-xs uppercase tracking-wide text-accent font-semibold mb-1">Check in</p>
      <p className="text-sm text-slate-300 mb-3">
        How was your {fmtDist(run.distance, units, 1)} run on {fmtDay(run.date, { weekday: "long" })}?
      </p>
      <div className="space-y-3">
        <RpePicker value={rpe} onChange={setRpe} />
        <Segmented value={feel ?? ("" as Feel)} onChange={setFeel} options={FEELS} />
        <Button className="w-full" disabled={!rpe || !feel || busy} onClick={save}>Save</Button>
      </div>
    </Card>
  );
}

export function Home() {
  const { data, error, loading, reload } = useAsync(api.today);
  const [logOpen, setLogOpen] = useState(false);
  const [result, setResult] = useState<LogResult | null>(null);
  if (loading && !data) return <Screen title="Today"><Spinner /></Screen>;
  if (error && !data) return <Screen title="Today"><ErrorBox message={error} onRetry={reload} /></Screen>;
  const t = data!;
  const notStarted = t.today < t.plan_start;
  const weekStart = addDays(t.today, -weekday(t.today));
  const pct = t.week.planned > 0 ? Math.min(100, (t.week.done / t.week.planned) * 100) : 0;

  return (
    <Screen title={fmtDay(t.today, { weekday: "long", month: "long", day: "numeric" })}
      right={<button onClick={() => setLogOpen(true)} className="text-accent min-h-11 pl-3 font-semibold">+ Log</button>}>
      {result && <ResultCard result={result} onClose={() => setResult(null)} />}
      {t.checkin && !result && <CheckIn run={t.checkin} units={t.units} />}
      {t.workout ? (
        <Card onClick={() => navigate(`/workout/${t.workout!.id}`)}>
          <p className="text-xs uppercase tracking-wide text-accent font-semibold mb-2">Today</p>
          <WorkoutSummary w={t.workout} units={t.units} big />
          {t.workout.status !== "planned" && (
            <p className="text-sm text-accent mt-2">{STATUS_LABEL[t.workout.status] ?? t.workout.status}{t.workout.run ? ` · ${fmtDist(t.workout.run.distance, t.units, 2)} in ${t.workout.run.duration}` : ""}</p>
          )}
          {t.workout.steps && t.workout.steps.length > 1 && (
            <div className="mt-3 border-t border-line/60 pt-1"><Steps steps={t.workout.steps} units={t.units} /></div>
          )}
        </Card>
      ) : (
        <Card>
          <p className="text-xs uppercase tracking-wide text-accent font-semibold mb-1">Today</p>
          <h2 className="text-2xl font-bold">{notStarted ? "Plan starts soon" : "Rest day"}</h2>
          <p className="text-slate-400 text-sm mt-1">
            {notStarted ? `Your plan starts ${fmtDay(t.plan_start, { weekday: "long", month: "short", day: "numeric" })}.` : "Recovery is training too."}
          </p>
        </Card>
      )}

      {t.workout && t.workout.status === "planned" && t.workout.category !== "race" && (
        <Button className="w-full" onClick={() => setLogOpen(true)}>Log this run</Button>
      )}

      {t.next && (
        <Card onClick={() => navigate(`/workout/${t.next!.id}`)}>
          <p className="text-xs uppercase tracking-wide text-slate-400 font-semibold mb-2">Next · {fmtDay(t.next.date)}</p>
          <WorkoutSummary w={t.next} units={t.units} />
        </Card>
      )}

      {t.week.index !== null && (
        <Card>
          <div className="flex items-baseline justify-between mb-2">
            <h3 className="font-semibold">Week {t.week.index} · {PHASE_LABEL[t.week.phase ?? ""] ?? t.week.phase}{t.week.is_cutback ? " · cutback" : ""}</h3>
            <span className="text-sm text-slate-400 tabular">{t.week.done.toFixed(1)} / {fmtDist(t.week.planned, t.units)}</span>
          </div>
          <div className="h-2 rounded-full bg-panel-2 overflow-hidden"><div className="h-full bg-accent" style={{ width: `${pct}%` }} /></div>
          <div className="grid grid-cols-7 gap-1 mt-3 text-center">
            {DAYS.map((d, i) => {
              const date = addDays(weekStart, i);
              const run = t.week.runs.find((r) => r.date === date);
              const isToday = date === t.today;
              return (
                <button key={d} disabled={!run} onClick={() => run && navigate(`/workout/${run.id}`)} className="flex flex-col items-center gap-1 py-1">
                  <span className={`text-[11px] ${isToday ? "text-accent font-semibold" : "text-slate-500"}`}>{d}</span>
                  <span className={`h-2.5 w-2.5 rounded-full ${run ? CATEGORY_STYLE[run.category].dot : "bg-line/60"} ${run?.status === "completed" ? "ring-2 ring-accent" : run?.status === "partial" ? "ring-2 ring-amber-400" : run?.status === "missed" ? "opacity-30" : ""}`} />
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {t.race && t.race.days >= 0 && (
        <Card>
          <div className="flex items-center gap-4">
            <div className="text-4xl font-bold tabular text-accent">{t.race.days}</div>
            <div>
              <div className="font-semibold">{t.race.days === 1 ? "day" : "days"} to your {GOAL_LABEL[t.race.goal] ?? t.race.goal}</div>
              <div className="text-sm text-slate-400">{fmtDay(t.race.date, { weekday: "long", month: "long", day: "numeric" })}</div>
            </div>
          </div>
        </Card>
      )}
      <LogRunSheet open={logOpen} onClose={() => setLogOpen(false)} units={t.units} onLogged={setResult} />
    </Screen>
  );
}
