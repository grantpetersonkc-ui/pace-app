import { useState } from "react";
import { api, type Units } from "../api";
import { addDays, isoDate } from "../format";
import { Button, DayPicker, Field, inputCls, Segmented } from "../components/ui";

type Goal = "5k" | "10k" | "half" | "marathon" | "maintenance";
const DIST_OPTIONS = [
  { value: "1mi", label: "1 mile" }, { value: "5k", label: "5K" }, { value: "10k", label: "10K" },
  { value: "half", label: "Half" }, { value: "marathon", label: "Marathon" },
];

export interface ScheduleState {
  goal: Goal; useDate: boolean; raceDate: string; weeks: number; weekly: string; longest: string;
  experience: string; runs: number; longDay: number; restDays: number[]; units: Units;
}

/** Defaults from SPEC §5: 3–4 runs/week, long run Saturday, Sunday rest, miles. */
export function defaultState(): ScheduleState {
  return {
    goal: "half", useDate: true, raceDate: addDays(isoDate(new Date()), 7 * 14), weeks: 12,
    weekly: "15", longest: "6", experience: "intermediate", runs: 4, longDay: 5, restDays: [6], units: "mi",
  };
}

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [s, setS] = useState<ScheduleState>(defaultState);
  const [fitDist, setFitDist] = useState("5k");
  const [fitTime, setFitTime] = useState("");
  const [estimate, setEstimate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<ScheduleState>) => setS((x) => ({ ...x, ...patch }));

  const toggleRest = (d: number) =>
    set({ restDays: s.restDays.includes(d) ? s.restDays.filter((x) => x !== d) : [...s.restDays, d] });

  const steps = ["Goal", "Running now", "Fitness", "Schedule"];
  const canNext = [
    s.goal === "maintenance" || (s.useDate ? !!s.raceDate : s.weeks >= 8),
    Number(s.weekly) > 0 && Number(s.longest) >= 0,
    /^\d{1,2}(:\d{2}){1,2}$/.test(fitTime.trim()),
    7 - s.restDays.length >= s.runs && !s.restDays.includes(s.longDay),
  ][step];

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const raceGoal = s.goal !== "maintenance";
      await api.onboard({
        units: s.units, goal: s.goal,
        race_date: raceGoal && s.useDate ? s.raceDate : null,
        plan_weeks: raceGoal && s.useDate ? null : s.weeks,
        weekly: Number(s.weekly), longest_run: Number(s.longest),
        runs_per_week: s.runs, long_run_day: s.longDay, rest_days: s.restDays,
        experience: s.experience, preferred_time: "early-morning",
        fitness: { distance: estimate ? "5k" : fitDist, time: fitTime.trim(), is_estimate: estimate },
      });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh pt-safe pb-safe pl-safe pr-safe">
      <div className="max-w-xl mx-auto px-5 pt-4 pb-28 space-y-6">
        <div>
          <div className="flex gap-1.5 mb-4">
            {steps.map((_, i) => <div key={i} className={`h-1 flex-1 rounded-full ${i <= step ? "bg-accent" : "bg-line"}`} />)}
          </div>
          <p className="text-sm text-slate-400">Step {step + 1} of {steps.length}</p>
          <h1 className="text-2xl font-bold">{["What are you training for?", "Your running right now", "How fit are you?", "Your week"][step]}</h1>
        </div>

        {step === 0 && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-2">
              {(["5k", "10k", "half", "marathon", "maintenance"] as Goal[]).map((g) => (
                <button key={g} onClick={() => set({ goal: g })}
                  className={`min-h-14 rounded-xl border text-left px-4 ${s.goal === g ? "border-accent bg-accent/10" : "border-line bg-panel"} ${g === "maintenance" ? "col-span-2" : ""}`}>
                  <div className="font-semibold">{{ "5k": "5K", "10k": "10K", half: "Half marathon", marathon: "Marathon", maintenance: "Stay fit" }[g]}</div>
                  {g === "maintenance" && <div className="text-xs text-slate-400">No race, steady training</div>}
                </button>
              ))}
            </div>
            {s.goal !== "maintenance" && (
              <Segmented value={s.useDate ? "date" : "weeks"} onChange={(v) => set({ useDate: v === "date" })}
                options={[{ value: "date", label: "Race date" }, { value: "weeks", label: "Plan length" }]} />
            )}
            {s.goal !== "maintenance" && s.useDate ? (
              <Field label="Race date" hint="Plans run 8–20 weeks. Further out, the plan starts later.">
                <input type="date" className={inputCls} value={s.raceDate} onChange={(e) => set({ raceDate: e.target.value })} />
              </Field>
            ) : (
              <Field label={`Plan length: ${s.weeks} weeks`}>
                <input type="range" min={8} max={20} value={s.weeks} onChange={(e) => set({ weeks: Number(e.target.value) })} className="w-full accent-[#c6f432]" />
              </Field>
            )}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <Segmented value={s.units} onChange={(u) => set({ units: u })} options={[{ value: "mi", label: "Miles" }, { value: "km", label: "Kilometres" }]} />
            <Field label={`Weekly distance lately (${s.units})`} hint="Average of the last 3–4 weeks.">
              <input inputMode="decimal" className={inputCls} value={s.weekly} onChange={(e) => set({ weekly: e.target.value })} />
            </Field>
            <Field label={`Longest run recently (${s.units})`}>
              <input inputMode="decimal" className={inputCls} value={s.longest} onChange={(e) => set({ longest: e.target.value })} />
            </Field>
            <Field group label="Experience">
              <Segmented value={s.experience} onChange={(v) => set({ experience: v })}
                options={[{ value: "beginner", label: "New" }, { value: "intermediate", label: "Some" }, { value: "advanced", label: "Lots" }]} />
            </Field>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <Segmented value={estimate ? "guess" : "race"} onChange={(v) => setEstimate(v === "guess")}
              options={[{ value: "race", label: "Recent race" }, { value: "guess", label: "Best guess" }]} />
            {!estimate ? (
              <>
                <Field label="Distance">
                  <select className={inputCls} value={fitDist} onChange={(e) => setFitDist(e.target.value)}>
                    {DIST_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </Field>
                <Field label="Finish time" hint="mm:ss or h:mm:ss, from the last 2–3 months.">
                  <input className={inputCls} placeholder="25:00" value={fitTime} onChange={(e) => setFitTime(e.target.value)} />
                </Field>
              </>
            ) : (
              <Field label="What could you run a 5K in today?" hint="We'll schedule a short time trial in week 1 to check it.">
                <input className={inputCls} placeholder="27:30" value={fitTime} onChange={(e) => setFitTime(e.target.value)} />
              </Field>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-6">
            <Field label={`Runs per week: ${s.runs}`}>
              <input type="range" min={2} max={6} value={s.runs} onChange={(e) => set({ runs: Number(e.target.value) })} className="w-full accent-[#c6f432]" />
            </Field>
            <Field group label="Long run day">
              <DayPicker value={[s.longDay]} onToggle={(d) => set({ longDay: d })} disabled={s.restDays} />
            </Field>
            <Field group label="Rest days (never scheduled)">
              <DayPicker value={s.restDays} onToggle={toggleRest} disabled={[s.longDay]} />
            </Field>
            {7 - s.restDays.length < s.runs && <p className="text-sm text-amber-300">Not enough free days for {s.runs} runs.</p>}
          </div>
        )}

        {error && <p className="text-sm text-rose-300">{error}</p>}
        {step === 0 && (
          <label className="block text-center text-sm text-slate-400">
            Moving from another phone? <span className="text-accent underline">Restore a backup</span>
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

      <div className="fixed bottom-0 inset-x-0 bg-ink/95 border-t border-line pb-safe pl-safe pr-safe">
        <div className="max-w-xl mx-auto flex gap-2 p-3">
          {step > 0 && <Button kind="secondary" onClick={() => setStep(step - 1)}>Back</Button>}
          {step < steps.length - 1 ? (
            <Button className="flex-1" disabled={!canNext} onClick={() => setStep(step + 1)}>Next</Button>
          ) : (
            <Button className="flex-1" disabled={!canNext || busy} onClick={submit}>{busy ? "Building…" : "Build my plan"}</Button>
          )}
        </div>
      </div>
    </div>
  );
}
