import { scrollToTop } from "../router";
import { useCloud } from "../cloud";
import { SignInPanel } from "./Account";
import { AboutFields, aboutBody, ageInvalid, type About } from "../components/AboutFields";
import { parseTime, TimeWheel } from "../components/TimeWheel";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type Plan, type Units } from "../api";
import { addDays, CATEGORY_STYLE, fmtDay, GOAL_LABEL, isoDate, PHASE_LABEL, PHASE_STYLE } from "../format";
import { setName } from "../prefs";
import { Welcome } from "./Welcome";
import { Icon } from "../components/Icon";
import { Button, Choice, DayPicker, Field, inputCls, Segmented, Sheet } from "../components/ui";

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

export function Onboarding({ onDone }: { onDone: (tour?: boolean) => void }) {
  const [welcome, setWelcome] = useState(() => { try { return localStorage.getItem("pace-welcome") !== "1"; } catch { return true; } });
  const [step, setStepRaw] = useState(0);
  const stepAnim = useRef("pg-fade");
  const setStep = (n: number) => { stepAnim.current = n > step ? "pg-fwd" : "pg-back"; setStepRaw(n); scrollToTop(); };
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
  const [about, setAbout] = useState<About>({ age: "", weight: "", injuries: [], injuredNow: false });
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
  const canNext = [goal === "maintenance" || (useDate ? !!raceDate : weeks >= 8), days.length >= runs && runs >= 2, timeOk, !ageInvalid(about.age)][step];
  const body = {
    units, goal, race_date: goal !== "maintenance" && useDate ? raceDate : null,
    plan_weeks: goal !== "maintenance" && useDate ? null : weeks, weekly, longest_run: longest,
    runs_per_week: runs, long_run_day: longDay, rest_days: restDays, experience, preferred_time: "early-morning",
    fitness: { distance: estimate ? "5k" : fitDist, time: fitTime.trim(), is_estimate: estimate },
    start_today: !isMonday && startToday,
    ...aboutBody(about, units),
  };

  const typing = useTyping();
  const cloud = useCloud();
  const [signInOpen, setSignInOpen] = useState(false);
  // signed in and the account had no plan: carry on with setup; it backs up as soon as the plan is built
  useEffect(() => { if (signInOpen && cloud.user && cloud.status === "idle") setSignInOpen(false); }, [signInOpen, cloud.user, cloud.status]);
  if (welcome) return <Welcome onDone={() => { try { localStorage.setItem("pace-welcome", "1"); } catch { /* private mode */ } setWelcome(false); }} />;
  if (generating) return <Generating body={body} onDone={onDone} onError={(m) => { setGenerating(false); setError(m); }} />;

  const titles = ["What are you training for?", "When can you run?", "Where's your fitness now?", "A bit about you"];
  const last = titles.length - 1;
  const weeksOut = Math.round((new Date(raceDate).getTime() - Date.now()) / (7 * 864e5));
  return (
    <div className="min-h-dvh pt-safe pb-safe pl-safe pr-safe">
      <div key={step} className={`max-w-xl mx-auto px-5 pt-4 pb-40 space-y-6 ${stepAnim.current}`}>
        <div>
          <div className="grid grid-cols-4 gap-1.5 mb-5">{titles.map((_, i) => <div key={i} className={`h-1 rounded-full ${i <= step ? "bg-accent" : "bg-line"}`} />)}</div>
          {step > 0 ? <button className="text-sm text-muted min-h-8" onClick={() => setStep(step - 1)}>‹ Step {step + 1} of {titles.length}</button> : <p className="text-sm text-muted">Step 1 of {titles.length}</p>}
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
                  <Field label="Race date" hint={weeksOut > 0 ? `Set this to your race day. That's ${weeksOut} weeks out; plans run 8–20 weeks, and further out the plan starts later.` : undefined}>
                    <input type="date" className={inputCls} value={raceDate} onChange={(e) => setRaceDate(e.target.value)} />
                  </Field>
                ) : (
                  <Field label={`Plan length · ${weeks} weeks`}>
                    <input type="range" min={8} max={20} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
                  </Field>
                )}
              </>
            )}
            <Field label="Your first name (optional)"><input className={inputCls} value={name} onChange={(e) => setNameField(e.target.value)} placeholder="For the greeting on Today"
              autoComplete="given-name" autoCapitalize="words" enterKeyHint="done" onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /></Field>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-6">
            <Field group label="Runs per week" hint={days.length < 6 ? `Pick more days below to run ${days.length + 1}+ times a week.` : undefined}>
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
                  <TimeWheel label="Race time" value={fitTime} onChange={setFitTime} rows={3} />
                </div>
              ) : (
                <Field group label="What could you run a 5K in today?" hint="Week 1 starts with a short time trial to check it.">
                  <TimeWheel label="5K time" value={fitTime} onChange={setFitTime} rows={3} />
                </Field>
              )}
            </div>
            <Field group label="Running experience">
  <Segmented value={experience} onChange={setExperience} label="Experience"
              options={[{ value: "beginner", label: "New" }, { value: "intermediate", label: "Some" }, { value: "advanced", label: "Lots" }]} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Weekly ${units} · ${weekly}`}>
                <input type="range" aria-label={`${units === "mi" ? "Miles" : "Kilometres"} per week lately`} min={0} max={units === "mi" ? 60 : 100} value={weekly} onChange={(e) => setWeekly(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
              </Field>
              <Field label={`Longest run · ${longest}`}>
                <input type="range" aria-label={`Longest run in the last month, ${units}`} min={0} max={units === "mi" ? 22 : 35} value={longest} onChange={(e) => setLongest(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
              </Field>
            </div>

          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <p className="text-[15px] text-ink/80 -mt-2">So your plan builds at the right speed for your body. Skip anything you'd rather not share.</p>
            <AboutFields value={about} onChange={setAbout} units={units} />
          </div>
        )}

        {error && <p className="text-sm text-bad-text">{error}</p>}
        {step === 0 && cloud.status !== "off" && !cloud.user && (
          <button type="button" onClick={() => setSignInOpen(true)} className="block w-full text-center text-sm text-muted">
            Have a Pace account? <span className="text-accent-text font-semibold underline">Sign in to get your plan back</span>
          </button>
        )}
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
      <Sheet open={signInOpen} onClose={() => setSignInOpen(false)} title="Sign in">
        <SignInPanel intro="If your account has a plan, it'll load straight onto this phone." />
      </Sheet>
      <div className={`fixed bottom-0 inset-x-0 bg-bg pb-safe pl-safe pr-safe transition-opacity duration-150 ${typing ? "opacity-0 pointer-events-none" : ""}`} aria-hidden={typing || undefined}>
        <div aria-hidden="true" className="absolute -top-8 inset-x-0 h-8 bg-gradient-to-t from-bg to-transparent pointer-events-none" />
        <div className="max-w-xl mx-auto p-4">
          {step < last
            ? <Button className="w-full" disabled={!canNext} onClick={() => setStep(step + 1)}>Continue</Button>
            : <Button className="w-full" disabled={!canNext} onClick={() => { setName(name); setError(null); setGenerating(true); }}>Build my plan</Button>}
        </div>
      </div>
    </div>
  );
}

const BUILD_STEPS = ["Reading your goal", "Setting your paces", "Laying out your weeks", "Placing workouts", "Checking the guardrails"];

/** When each piece of the real plan appears, in seconds from the moment the engine returns it. Uneven on purpose:
 *  weeks come quicker as it gets going, it pauses where the phase changes, workouts land in bursts. */
function buildTimeline(plan: Plan) {
  const n = plan.weeks.length;
  const zones = plan.paces.filter((z) => ["E", "T", "I"].includes(z.zone) || (z.zone === "RP" && plan.race_date));
  const paceAt = 0.45;
  let t = paceAt + zones.length * 0.2 + 0.15;
  const weeksAt = t;
  const weekTimes: number[] = [];
  plan.weeks.forEach((w, i) => {
    if (i > 0 && w.phase !== plan.weeks[i - 1].phase) t += 0.24;
    t += 0.14 - 0.09 * (i / Math.max(1, n - 1));
    weekTimes.push(t);
  });
  const workoutsAt = t + 0.15;
  const checksAt = workoutsAt + 1.0;
  const max = maxIncrease(plan);
  const cutbacks = plan.weeks.filter((w) => w.is_cutback).length;
  const checks = [
    `Mileage grows at most ${max}% a week`,
    "No hard days back to back",
    cutbacks ? `${cutbacks} lighter ${cutbacks === 1 ? "week" : "weeks"} to recover` : "",
    plan.weeks.some((w) => w.phase === "taper") ? "A taper so you're fresh on race day" : "",
    (plan.adjustments?.length ?? 0) > 0 ? "Adjusted for your age and injuries" : "",
  ].filter(Boolean);
  const checkTimes = checks.map((_, i) => checksAt + 0.3 * (i + 1));
  const all = plan.weeks.flatMap((w) => w.workouts).filter((w) => w.category !== "race");
  return { zones, paceAt, weeksAt, weekTimes, workoutsAt, checksAt, checks, checkTimes, end: checksAt + 0.3 * checks.length + 0.2,
    runs: all.length, workouts: all.filter((w) => w.category === "quality").length };
}

/** Workouts land in three bursts with short holds between, not a steady count. */
const bursts = (f: number) => f < 0.35 ? 0.45 * (f / 0.35) : f < 0.5 ? 0.45 : f < 0.8 ? 0.45 + 0.45 * ((f - 0.5) / 0.3) : f < 0.9 ? 0.9 : Math.min(1, 0.9 + (f - 0.9));

/** Builds the real plan, then shows that plan being put together: paces, then each week, then workouts, then checks. */
function Generating({ body, onDone, onError }: { body: Record<string, unknown>; onDone: (tour: boolean) => void; onError: (m: string) => void }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [now, setNow] = useState(0);
  const [ready, setReady] = useState(false);
  const started = useRef(performance.now());
  const arrived = useRef<number | null>(null);
  const shownPct = useRef(0);
  useEffect(() => {
    let alive = true;
    api.onboard(body).then(() => api.plan()).then((p) => {
      if (!alive) return;
      arrived.current = performance.now();
      setPlan(p);
    }, (e) => alive && onError((e as Error).message));
    let raf = 0;
    const tick = () => { setNow(performance.now()); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => { alive = false; cancelAnimationFrame(raf); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const tl = useMemo(() => (plan ? buildTimeline(plan) : null), [plan]);
  const t = arrived.current != null ? (now - arrived.current) / 1000 : -1;
  const wait = (now - started.current) / 1000;

  // where we are
  let stage = 0, pct = 5 * (1 - Math.exp(-wait / 1.2)), placed = 0, counted = 0, checked = 0, zonesShown = 0;
  if (tl && t >= 0) {
    zonesShown = Math.max(0, Math.min(tl.zones.length, Math.floor((t - tl.paceAt) / 0.2) + 1));
    placed = tl.weekTimes.filter((x) => x <= t).length;
    const wf = Math.max(0, Math.min(1, (t - tl.workoutsAt) / (tl.checksAt - tl.workoutsAt)));
    counted = t >= tl.workoutsAt ? bursts(wf) : 0;
    checked = tl.checkTimes.filter((x) => x <= t).length;
    if (t < tl.paceAt) { stage = 0; pct = 6 * (t / tl.paceAt); }
    else if (t < tl.weeksAt) { stage = 1; pct = 6 + 14 * ((t - tl.paceAt) / (tl.weeksAt - tl.paceAt)); }
    else if (t < tl.workoutsAt) { stage = 2; pct = 20 + 48 * (placed / tl.weekTimes.length); }
    else if (t < tl.checksAt) { stage = 3; pct = 68 + 16 * counted; }
    else if (t < tl.end) { stage = 4; pct = 84 + 15 * (checked / Math.max(1, tl.checks.length)); }
    else { stage = 5; pct = 100; }
  }
  shownPct.current = Math.max(shownPct.current, pct);
  const shown = Math.floor(shownPct.current);
  const finished = stage === 5;
  useEffect(() => { if (!finished) return; const id = window.setTimeout(() => setReady(true), 650); return () => window.clearTimeout(id); }, [finished]);
  if (ready) return <PlanReady onDone={onDone} />;

  const weeks = plan?.weeks ?? [];
  const maxKm = Math.max(1, ...weeks.map((w) => w.distance));
  const cur = placed > 0 ? weeks[placed - 1] : null;
  const u = plan?.units ?? "mi";
  return (
    <div className="pl-safe pr-safe"><div className="min-h-dvh pt-safe pb-safe flex flex-col max-w-md mx-auto px-6">
      <div className="flex-1 flex flex-col justify-center">
        <h1 className="display text-[28px] font-black text-center">{finished ? "Your plan is ready" : "Building your plan"}</h1>

        <section aria-hidden="true" className="mt-5 rounded-2xl bg-surface p-4">
          <div className="flex items-end gap-[3px] h-[104px]">
            {(weeks.length ? weeks : Array.from({ length: 12 }, () => null)).map((w, i) => {
              const on = w && i < placed;
              return (
                <div key={i} className="flex-1 h-full flex items-end">
                  <div className={`w-full rounded-t-[3px] ${on ? `${PHASE_STYLE[w!.phase]?.bar ?? "bg-easy"} grow-y` : w ? "bg-raised" : "skel"}`}
                    style={{ height: w ? `${Math.max(8, (w.distance / maxKm) * 100)}%` : `${30 + ((i * 37) % 50)}%`, transformOrigin: "bottom", animationDuration: ".35s", animationDelay: "0s" }} />
                </div>
              );
            })}
          </div>
          <div className="mt-3 min-h-[44px] text-[13.5px]">
            {stage <= 1 && (
              <div className="flex flex-wrap gap-1.5">
                {tl ? tl.zones.slice(0, zonesShown).map((z) => (
                  <span key={z.zone} className="pop rounded-full bg-raised px-2.5 py-1 font-semibold tabular">{z.label} <span className="text-muted font-normal">{z.fast}–{z.slow}</span></span>
                )) : <span className="text-muted">Reading your goal, schedule and fitness…</span>}
              </div>
            )}
            {stage === 2 && cur && (
              <p className="tabular"><b className="display text-[20px]">Week {placed}</b> <span className="text-muted">of {weeks.length} · {PHASE_LABEL[cur.phase] ?? cur.phase} · {cur.distance} {u}{cur.is_cutback ? " · lighter" : ""}</span></p>
            )}
            {stage === 3 && tl && (
              <p className="tabular"><b className="display text-[20px]">{Math.round(tl.runs * counted)}</b> <span className="text-muted">{Math.round(tl.runs * counted) === 1 ? "run" : "runs"}</span> · <b className="display text-[20px]">{Math.round(tl.workouts * counted)}</b> <span className="text-muted">{Math.round(tl.workouts * counted) === 1 ? "workout" : "workouts"} placed on your days</span></p>
            )}
            {stage >= 4 && tl && (
              <ul className="space-y-1">
                {tl.checks.map((c, i) => (
                  <li key={c} className={`flex items-center gap-2 ${i < checked ? "" : "text-dim"}`}>
                    <span className={`h-4 w-4 shrink-0 rounded-full flex items-center justify-center ${i < checked ? "bg-good text-white" : "border-2 border-line"}`}>
                      {i < checked && <svg className="pop" width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>}
                    </span>{c}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <div className="mt-5 space-y-2">
          <div className="flex justify-between items-baseline">
            <span className="cap">{finished ? "Done" : `${BUILD_STEPS[stage]}…`}</span>
            <span className="display text-[22px] font-black tabular">{shown}%</span>
          </div>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={shown} aria-label="Building your plan" className="h-2 rounded-full bg-raised overflow-hidden">
            <div className="h-full bg-accent rounded-full" style={{ width: `${shown}%` }} />
          </div>
        </div>
        <ul className="mt-5 space-y-2">
          {BUILD_STEPS.map((s, i) => {
            const ok = i < stage;
            return (
              <li key={s} className={`flex items-center gap-2.5 text-[14px] ${ok || i === stage ? "" : "text-dim"}`}>
                <span className={`h-[18px] w-[18px] shrink-0 rounded-full flex items-center justify-center ${ok ? "bg-accent text-black" : i === stage ? "border-2 border-accent" : "border-2 border-line"}`}>
                  {ok && <svg className="pop" aria-label="Done" role="img" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>}
                </span>
                {s}
              </li>
            );
          })}
        </ul>
      </div>
    </div></div>
  );
}

const PHASE_ABOUT: Record<string, string> = {
  base: "Easy miles and strides to build your engine.",
  reentry: "Gentle running to get you moving again.",
  build: "Tempo, threshold and intervals to raise your speed.",
  peak: "Your biggest weeks, with race-pace practice.",
  taper: "Ease back so you're fresh and fast on race day.",
  maintain: "Steady running to keep you fit.",
};
const PHASE_INFO = (ph: string) => ({ color: PHASE_STYLE[ph]?.bar ?? "bg-easy", text: PHASE_STYLE[ph]?.text ?? "", about: PHASE_ABOUT[ph] ?? "" });

/** Plain-English facts about a plan, worked out from its weeks. */
function summarise(plan: Plan) {
  const weeks = plan.weeks;
  const phases: { phase: string; from: number; to: number }[] = [];
  for (const w of weeks) {
    const last = phases[phases.length - 1];
    if (last && last.phase === w.phase) last.to = w.index; else phases.push({ phase: w.phase, from: w.index, to: w.index });
  }
  const counts = weeks.map((w) => w.workouts.filter((x) => x.category !== "race").length);
  const runs = counts.sort((a, b) => counts.filter((c) => c === b).length - counts.filter((c) => c === a).length)[0] ?? 0;
  // a short first week (plan started mid-week) isn't a fair starting point
  const full = weeks.filter((w) => w.workouts.length >= runs);
  const startMiles = (full[0] ?? weeks[0])?.distance ?? 0;
  const peakMiles = Math.max(...weeks.map((w) => w.distance));
  const longs = weeks.flatMap((w) => w.workouts).filter((x) => x.category === "long").map((x) => x.distance);
  const types = [...new Set(weeks.flatMap((w) => w.workouts).filter((x) => x.category === "quality")
    .map((x) => x.title.replace(/\s*[\d×].*$/, "").toLowerCase()))];
  return {
    phases, runs, startMiles, peakMiles,
    longFrom: longs.length ? Math.min(longs[0], ...longs.slice(0, 2)) : 0, longTo: longs.length ? Math.max(...longs) : 0,
    cutbacks: weeks.filter((w) => w.is_cutback).length,
    types,
  };
}

const listJoin = (xs: string[]) => xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** The moment after the plan is built: a check that draws itself, a burst, then the plan in one line. */
function PlanReady({ onDone }: { onDone: (tour: boolean) => void }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [pred, setPred] = useState<string | null>(null);
  const [stage, setStage] = useState<"done" | "summary">("done");
  useEffect(() => {
    api.plan().then((p) => {
      setPlan(p);
      api.predictions().then((ps) => setPred(ps.find((x) => x.distance === p.goal)?.time ?? null)).catch(() => undefined);
    }).catch(() => undefined);
  }, []);
  if (stage === "summary" && plan) return <PlanSummary plan={plan} pred={pred} onDone={onDone} />;
  const chips = plan ? [
    `${plan.weeks.length} weeks`,
    plan.goal === "maintenance" ? "Stay fit" : GOAL_LABEL[plan.goal],
    plan.race_date ? fmtDay(plan.race_date, { month: "short", day: "numeric" }) : null,
  ].filter(Boolean) as string[] : [];
  return (
    <div className="pl-safe pr-safe overflow-hidden"><div className="min-h-dvh pt-safe pb-safe flex flex-col max-w-md mx-auto px-6">
      <div className="flex-1 flex flex-col items-center justify-center text-center">
        <div className="relative h-[132px] w-[132px]" aria-hidden="true">
          <span className="ready-glow absolute inset-0 rounded-full bg-accent/25 blur-2xl" />
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} className="ready-spark absolute left-1/2 top-1/2 h-2 w-2 -ml-1 -mt-1 rounded-full"
              style={{ ["--a" as string]: `${i * 30}deg`, background: i % 3 === 0 ? "var(--ink)" : "var(--accent)" }} />
          ))}
          <svg viewBox="0 0 132 132" className="relative h-full w-full -rotate-90">
            <circle cx="66" cy="66" r="58" fill="none" stroke="var(--accent)" strokeWidth="7" strokeLinecap="round" pathLength={1} className="ready-ring" />
          </svg>
          <svg viewBox="0 0 132 132" className="ready-fill absolute inset-0 h-full w-full">
            <circle cx="66" cy="66" r="50" fill="var(--accent)" />
            <path d="M44 68 L59 83 L89 51" fill="none" stroke="#000" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="ready-check" />
          </svg>
        </div>
        <p className="ready-line cap mt-8 !text-accent-text" style={{ animationDelay: "1.05s" }}>Plan complete</p>
        <h1 className="ready-line display text-[34px] font-black leading-[1.02] mt-2" style={{ animationDelay: "1.2s" }}>We have a plan<br />just for you</h1>
        {chips.length > 0 && (
          <div className="ready-line flex flex-wrap justify-center gap-2 mt-5" style={{ animationDelay: "1.45s" }}>
            {chips.map((c) => <span key={c} className="rounded-full bg-surface border border-line px-3 py-1.5 text-[13px] font-semibold">{c}</span>)}
          </div>
        )}
      </div>
      <div className="ready-line pb-6" style={{ animationDelay: "1.9s" }}>
        <Button className="w-full" disabled={!plan} onClick={() => setStage("summary")}>See how it works →</Button>
      </div>
    </div></div>
  );
}

function PlanSummary({ plan, pred, onDone }: { plan: Plan; pred: string | null; onDone: (tour: boolean) => void }) {
  const x = summarise(plan);
  const u = plan.units;
  const total = plan.weeks.length;
  const first = plan.weeks.flatMap((w) => w.workouts).sort((a, b) => a.date.localeCompare(b.date))[0];
  const today = isoDate(new Date());
  const firstWhen = first ? (first.date === today ? "Today" : fmtDay(first.date, { weekday: "long" })) : null;
  const race = plan.goal !== "maintenance";
  return (
    <div className="pl-safe pr-safe"><div className="min-h-dvh pt-safe pb-safe flex flex-col max-w-md mx-auto px-6">
      <div className="flex-1 pt-3 space-y-4 stagger">
        <div>
          <p className="cap !text-accent-text">Your {total}-week plan</p>
          <h1 className="display text-[32px] font-black leading-[1.02] mt-1.5">How it works</h1>
        </div>

        <section aria-label="Phases" className="space-y-3">
          <div className="flex h-3 rounded-full overflow-hidden gap-[3px]">
            {x.phases.map((ph) => (
              <span key={ph.phase + ph.from} className={`grow-x h-full first:rounded-l-full last:rounded-r-full ${PHASE_INFO(ph.phase).color ?? "bg-easy"}`}
                style={{ width: `${((ph.to - ph.from + 1) / total) * 100}%` }} />
            ))}
          </div>
          <ul className="space-y-2.5">
            {x.phases.map((ph) => (
              <li key={ph.phase + ph.from} className="flex gap-3">
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${PHASE_INFO(ph.phase).color ?? "bg-easy"}`} />
                <p className="text-[14px] leading-snug">
                  <b className={PHASE_INFO(ph.phase).text}>{PHASE_LABEL[ph.phase] ?? ph.phase}</b>
                  <span className="text-muted"> · {ph.from === ph.to ? `week ${ph.from}` : `weeks ${ph.from}–${ph.to}`}</span><br />
                  <span className="text-ink/80">{PHASE_INFO(ph.phase).about}</span>
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="What to expect" className="grid grid-cols-3 gap-2">
          <Fact label="Weekly" value={range(x.startMiles, x.peakMiles)} unit={u} />
          <Fact label="Long run" value={range(x.longFrom, x.longTo)} unit={u} />
          <Fact label="Runs" value={String(x.runs)} unit="a week" />
        </section>

        <ul className="space-y-2 text-[13.5px] leading-snug">
          <li className="flex gap-2.5"><span className="text-accent-text pt-0.5"><Icon name="trend" /></span><span>Miles build gradually, never more than {maxIncrease(plan)}% a week{x.cutbacks ? `, with ${x.cutbacks} lighter weeks to recover` : ""}.</span></li>
          {x.types.length > 0 && <li className="flex gap-2.5"><span className="text-accent-text pt-0.5"><Icon name="bolt" /></span><span>Mostly easy running, plus one workout a week: {listJoin(x.types.slice(0, 4))}.</span></li>}
          <li className="flex gap-2.5"><span className="text-accent-text pt-0.5"><Icon name="refresh" /></span><span>Your paces update as you get fitter, and the plan adjusts when life gets in the way.</span></li>
          {race && pred && <li className="flex gap-2.5"><span className="text-accent-text pt-0.5"><Icon name="target" /></span><span>Today's fitness predicts <b>{pred}</b>{plan.race_date ? ` for ${fmtDay(plan.race_date, { month: "short", day: "numeric" })}` : ""}. Training aims to beat it.</span></li>}
        </ul>

        {(plan.adjustments?.length ?? 0) > 0 && (
          <section aria-label="Built around you" className="rounded-xl bg-surface p-4 space-y-2">
            <p className="cap !text-accent-text">Built around you</p>
            <ul className="space-y-1.5 text-[13.5px] leading-snug">
              {plan.adjustments!.map((n) => <li key={n} className="flex gap-2.5"><span className="text-accent-text pt-0.5"><Icon name="check" /></span><span>{n}</span></li>)}
            </ul>
          </section>
        )}

        {first && (
          <div className="rounded-xl bg-surface px-4 py-3 flex items-center gap-3">
            <span className={`w-1 self-stretch rounded ${CATEGORY_STYLE[first.category].bar}`} />
            <p className="text-[14px]"><span className="text-muted">First run</span> · <b>{firstWhen}</b> · {first.title}, {first.distance} {u}</p>
          </div>
        )}
      </div>

      <div className="pt-4 pb-4 space-y-1.5 ready-line" style={{ animationDelay: ".5s" }}>
        <p className="display text-[22px] text-accent-text text-center">You've got this.</p>
        <Button className="w-full" onClick={() => onDone(true)}>Show me around</Button>
        <button onClick={() => onDone(false)} className="w-full min-h-11 text-sm font-semibold text-muted">Skip the tour</button>
      </div>
    </div></div>
  );
}

function Fact({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="rounded-xl bg-surface px-3 py-2.5">
      <p className="text-[11px] text-muted font-semibold">{label}</p>
      <p className="display text-[22px] leading-tight mt-0.5 whitespace-nowrap">{value}</p>
      <p className="text-[11px] text-muted">{unit}</p>
    </div>
  );
}

/** True while the on-screen keyboard is up for a text field, so a pinned button doesn't ride on top of it. */
function useTyping() {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const isText = (el: Element | null) => el instanceof HTMLInputElement && ["text", "search", "email", "number", "tel"].includes(el.type) || el instanceof HTMLTextAreaElement;
    const on = (e: FocusEvent) => setTyping(isText(e.target as Element));
    const off = () => window.setTimeout(() => setTyping(isText(document.activeElement)), 50);
    document.addEventListener("focusin", on);
    document.addEventListener("focusout", off);
    return () => { document.removeEventListener("focusin", on); document.removeEventListener("focusout", off); };
  }, []);
  return typing;
}

/** "15→16", or just "5" when it doesn't change. */
const range = (a: number, b: number) => (Math.round(a) === Math.round(b) ? `${Math.round(a)}` : `${Math.round(a)}→${Math.round(b)}`);

/** The weekly mileage limit this plan was built with: 10% normally, lower for age or injury history. */
const maxIncrease = (plan: Plan) => {
  const a = plan.adjustments ?? [];
  return a.some((n) => n.includes("7%")) ? 7 : 10;
};
