import { parseTime, TimeWheel } from "../components/TimeWheel";
import { useEffect, useRef, useState } from "react";
import { api, type Units } from "../api";
import { addDays, isoDate } from "../format";
import { setName } from "../prefs";
import { Runner } from "../components/Runner";
import { Button, Choice, DayPicker, Field, inputCls, Segmented } from "../components/ui";

type Goal = "5k" | "10k" | "half" | "marathon" | "maintenance";
const GOALS: { g: Goal; label: string; weeks: string }[] = [
  { g: "5k", label: "5K", weeks: "8–12 weeks" }, { g: "10k", label: "10K", weeks: "10–14 weeks" },
  { g: "half", label: "Half marathon", weeks: "12–16 weeks" }, { g: "marathon", label: "Marathon", weeks: "16–20 weeks" },
  { g: "maintenance", label: "Just get fitter", weeks: "ongoing" },
];
const DIST_OPTIONS = [
  { value: "1mi", label: "1 mile" }, { value: "5k", label: "5K" }, { value: "10k", label: "10K" },
  { value: "half", label: "Half" }, { value: "marathon", label: "Marathon" },
];

const FIT_TYPICAL: Record<string, string> = { "1mi": "8:00", "5k": "27:30", "10k": "57:00", half: "2:05:00", marathon: "4:20:00" };

const nextMondayLabel = () => {
  const d = new Date();
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
};

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [step, setStepRaw] = useState(0);
  const stepAnim = useRef("pg-fade");
  const setStep = (n: number) => { stepAnim.current = n > step ? "pg-fwd" : "pg-back"; setStepRaw(n); window.scrollTo(0, 0); };
  const [goal, setGoal] = useState<Goal>("half");
  const [useDate, setUseDate] = useState(true);
  const [raceDate, setRaceDate] = useState(addDays(isoDate(new Date()), 7 * 14));
  const [weeks, setWeeks] = useState(12);
  const [units, setUnits] = useState<Units>("mi");
  const [runs, setRuns] = useState(4);
  const [days, setDays] = useState<number[]>([0, 2, 3, 5]);
  const [longDay, setLongDay] = useState(5);
  const [weekly, setWeekly] = useState(16);
  const [longest, setLongest] = useState(7);
  const [experience, setExperience] = useState("intermediate");
  const [fitDist, setFitDist] = useState("5k");
  const [fitTime, setFitTime] = useState("27:30");
  const [estimate, setEstimate] = useState(false);
  const [name, setNameField] = useState("");
  const isMonday = new Date().getDay() === 1;
  const [startToday, setStartToday] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  const restDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => !days.includes(d));
  const toggleDay = (d: number) => {
    if (days.includes(d)) { if (d !== longDay) setDays(days.filter((x) => x !== d)); }
    else setDays([...days, d].sort());
  };
  useEffect(() => { if (days.length < runs) setRuns(days.length); }, [days, runs]);
  const timeOk = parseTime(fitTime).some((x) => x > 0);
  const canNext = [goal === "maintenance" || (useDate ? !!raceDate : weeks >= 8), days.length >= runs && runs >= 2, timeOk][step];
  const body = {
    units, goal, race_date: goal !== "maintenance" && useDate ? raceDate : null,
    plan_weeks: goal !== "maintenance" && useDate ? null : weeks, weekly, longest_run: longest,
    runs_per_week: runs, long_run_day: longDay, rest_days: restDays, experience, preferred_time: "early-morning",
    fitness: { distance: estimate ? "5k" : fitDist, time: fitTime.trim(), is_estimate: estimate },
    start_today: !isMonday && startToday,
  };

  if (generating) return <Generating body={body} onDone={onDone} onError={(m) => { setGenerating(false); setError(m); }} />;

  const titles = ["What are you training for?", "When can you run?", "Where's your fitness now?"];
  const weeksOut = Math.round((new Date(raceDate).getTime() - Date.now()) / (7 * 864e5));
  return (
    <div className="min-h-dvh pt-safe pb-safe pl-safe pr-safe">
      <div key={step} className={`max-w-xl mx-auto px-5 pt-4 pb-32 space-y-6 ${stepAnim.current}`}>
        <div>
          <div className="grid grid-cols-3 gap-1.5 mb-5">{titles.map((_, i) => <div key={i} className={`h-1 rounded-full ${i <= step ? "bg-accent" : "bg-line"}`} />)}</div>
          {step > 0 ? <button className="text-sm text-muted min-h-8" onClick={() => setStep(step - 1)}>‹ Step {step + 1} of 3</button> : <p className="text-sm text-muted">Step 1 of 3</p>}
          <h1 className="display text-[36px] font-black mt-1">{titles[step]}</h1>
        </div>

        {step === 0 && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              {GOALS.map((x) => <Choice key={x.g} className="!py-2 min-h-11" on={goal === x.g} onClick={() => setGoal(x.g)} title={<span className="display text-[20px]">{x.label}</span>} right={<span className="cap !text-inherit">{x.weeks}</span>} />)}
            </div>
            {goal !== "maintenance" && (
              <>
                <Segmented value={useDate ? "date" : "weeks"} onChange={(v) => setUseDate(v === "date")} label="Plan by"
                  options={[{ value: "date", label: "Race date" }, { value: "weeks", label: "Plan length" }]} />
                {useDate ? (
                  <Field label="Race date" hint={weeksOut > 0 ? `That's ${weeksOut} weeks out. Plans run 8–20 weeks; further out, the plan starts later.` : undefined}>
                    <input type="date" className={inputCls} value={raceDate} onChange={(e) => setRaceDate(e.target.value)} />
                  </Field>
                ) : (
                  <Field label={`Plan length · ${weeks} weeks`}>
                    <input type="range" min={8} max={20} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
                  </Field>
                )}
              </>
            )}
            <Field label="Your first name (optional)"><input className={inputCls} value={name} onChange={(e) => setNameField(e.target.value)} placeholder="For the greeting on Today" /></Field>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-6">
            <Field group label="Runs per week">
              <div className="grid grid-cols-5 gap-2">
                {[2, 3, 4, 5, 6].map((n) => (
                  <button key={n} type="button" aria-pressed={runs === n} disabled={n > days.length} onClick={() => setRuns(n)}
                    className={`h-12 rounded-[10px] border display text-[22px] disabled:opacity-30 ${runs === n ? "border-accent bg-accent-tint text-accent-text" : "border-line bg-surface"}`}>{n}</button>
                ))}
              </div>
            </Field>
            <Field group label="Which days can you run?" hint="Days you leave off are always rest days.">
              <DayPicker value={days} onToggle={toggleDay} />
            </Field>
            <Field group label="Long run day">
              <DayPicker value={[longDay]} tone="long" onToggle={(d) => { setLongDay(d); if (!days.includes(d)) setDays([...days, d].sort()); }} />
            </Field>
            {!isMonday && (
              <Field group label="Start training" hint={startToday
                ? `Week 1 is a short week: today through Sunday, then full weeks from ${nextMondayLabel()}.`
                : `Your first workout is on ${nextMondayLabel()}. Run easy until then if you like.`}>
                <Segmented value={startToday ? "today" : "monday"} onChange={(v) => setStartToday(v === "today")} label="Start training"
                  options={[{ value: "today", label: "Today" }, { value: "monday", label: nextMondayLabel() }]} />
              </Field>
            )}
            <Segmented value={units} onChange={setUnits} label="Units" options={[{ value: "mi", label: "Miles" }, { value: "km", label: "Kilometres" }]} />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div className="rounded-[14px] bg-surface p-4 space-y-3">
              <Segmented value={estimate ? "guess" : "race"} onChange={(v) => setEstimate(v === "guess")} label="Fitness from"
                options={[{ value: "race", label: "Recent race" }, { value: "guess", label: "Best guess" }]} />
              {!estimate ? (
                <div className="space-y-3">
                  <Field label="Distance">
                    <select className={inputCls} value={fitDist} onChange={(e) => { setFitDist(e.target.value); setFitTime(FIT_TYPICAL[e.target.value] ?? fitTime); }}>
                      {DIST_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </Field>
                  <Field group label="Time"><TimeWheel label="Time" value={fitTime} onChange={setFitTime} /></Field>
                </div>
              ) : (
                <Field group label="What could you run a 5K in today?" hint="Week 1 starts with a short time trial to check it.">
                  <TimeWheel label="5K time" value={fitTime} onChange={setFitTime} />
                </Field>
              )}
            </div>
            <Field group label="Running experience">
  <Segmented value={experience} onChange={setExperience} label="Experience"
              options={[{ value: "beginner", label: "New" }, { value: "intermediate", label: "Some" }, { value: "advanced", label: "Lots" }]} />
            </Field>
            <Field label={`${units === "mi" ? "Miles" : "Kilometres"} per week lately · ${weekly}`}>
              <input type="range" min={0} max={units === "mi" ? 60 : 100} value={weekly} onChange={(e) => setWeekly(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
            </Field>
            <Field label={`Longest run, last month · ${longest} ${units}`}>
              <input type="range" min={0} max={units === "mi" ? 22 : 35} value={longest} onChange={(e) => setLongest(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
            </Field>

          </div>
        )}

        {error && <p className="text-sm text-bad-text">{error}</p>}
        {step === 0 && (
          <label className="block text-center text-sm text-muted">
            Moving from another phone? <span className="text-accent-text font-semibold underline">Restore a backup</span>
            <input type="file" accept="application/json,.json" className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try { await api.importBackup(JSON.parse(await f.text())); onDone(); }
                catch (err) { setError(`Couldn't restore: ${(err as Error).message}`); }
              }} />
          </label>
        )}
      </div>
      <div className="fixed bottom-0 inset-x-0 bg-bg pb-safe pl-safe pr-safe">
        <div aria-hidden="true" className="absolute -top-8 inset-x-0 h-8 bg-gradient-to-t from-bg to-transparent pointer-events-none" />
        <div className="max-w-xl mx-auto p-4">
          {step < 2
            ? <Button className="w-full" disabled={!canNext} onClick={() => setStep(step + 1)}>Continue</Button>
            : <Button className="w-full" disabled={!canNext} onClick={() => { setName(name); setError(null); setGenerating(true); }}>Build my plan</Button>}
        </div>
      </div>
    </div>
  );
}

const STEP_SHORT = ["Reading your goal", "Setting paces", "Building workouts", "Checking mileage"];
const STEPS = ["Reading your goal and race date", "Setting your paces", "Building your weeks of workouts", "Checking mileage stays under +10% a week"];

/** Builds the plan while the runner runs; the bar never finishes before the engine does. */
function Generating({ body, onDone, onError }: { body: Record<string, unknown>; onDone: () => void; onError: (m: string) => void }) {
  const [pct, setPct] = useState(0);
  const [done, setDone] = useState(false);
  useEffect(() => {
    let alive = true;
    const started = Date.now();
    const work = api.onboard(body).then(() => { if (alive) setDone(true); }, (e) => alive && onError((e as Error).message));
    const t = setInterval(() => {
      const elapsed = (Date.now() - started) / 1000;
      setPct((p) => Math.max(p, Math.min(elapsed / 3.2, 0.95)));
    }, 50);
    void work;
    return () => { alive = false; clearInterval(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (done && pct >= 0.95) setPct(1); }, [done, pct]);
  const shown = Math.round(pct * 100);
  const finished = shown >= 100;
  const active = STEPS.findIndex((_, i) => pct < (i + 1) / STEPS.length);
  return (
    <div className="min-h-dvh pt-safe pb-safe pl-safe pr-safe flex flex-col max-w-xl mx-auto px-6">
      <div className="flex justify-center pt-14"><Runner /></div>
      <div className="text-center mt-4">
        <h1 className="display text-[36px] font-black">{finished ? "Your plan is ready" : "Generating your plan"}</h1>
      </div>
      <div className="mt-7 space-y-2.5">
        <div className="flex justify-between items-baseline">
          <span className="cap">{finished ? "Done" : STEP_SHORT[active] + "…"}</span>
          <span className="display text-[30px] font-black tabular">{shown}%</span>
        </div>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={shown} aria-label="Building your plan" className="h-2.5 rounded-full bg-raised overflow-hidden">
          <div className="h-full bg-accent rounded-full transition-[width] duration-200 ease-out" style={{ width: `${shown}%` }} />
        </div>
      </div>
      <ul className="mt-6 space-y-3.5">
        {STEPS.map((s, i) => {
          const ok = finished || i < active;
          return (
            <li key={s} className={`flex items-center gap-3 text-[15px] ${ok || i === active ? "" : "text-dim"}`}>
              <span className={`h-[22px] w-[22px] shrink-0 rounded-full flex items-center justify-center ${ok ? "bg-accent text-black" : i === active ? "border-2 border-accent" : "border-2 border-line"}`}>
                {ok && <svg className="pop" aria-label="Done" role="img" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>}
              </span>
              {s}
            </li>
          );
        })}
      </ul>
      <div className="flex-1" />
      <div className="pb-6">{finished ? <div className="pg-fade"><Button className="w-full" onClick={onDone}>See my plan</Button></div> : <p className="text-center text-sm text-dim h-[52px] flex items-center justify-center">Takes a few seconds.</p>}</div>
    </div>
  );
}
