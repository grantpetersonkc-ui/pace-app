import { useEffect, useState } from "react";
import { api, type Profile, type Units } from "../api";
import { Button, Card, DayPicker, ErrorBox, Field, inputCls, Screen, Segmented, Spinner } from "../components/ui";
import { DAYS_LONG, fmtDay, GOAL_LABEL, ZONE_STYLE } from "../format";
import { navigate } from "../router";
import { useAsync } from "../useAsync";

export function Settings({ onLoggedOut }: { onLoggedOut: () => void }) {
  const profile = useAsync(api.profile);
  const plan = useAsync(api.plan);
  const preds = useAsync(api.predictions);
  const changes = useAsync(api.changes);

  if (profile.loading && !profile.data) return <Screen title="Settings"><Spinner /></Screen>;
  if (profile.error && !profile.data) return <Screen title="Settings"><ErrorBox message={profile.error} onRetry={profile.reload} /></Screen>;
  const p = profile.data!;

  const reloadAll = () => { void profile.reload(); void plan.reload(); void preds.reload(); void changes.reload(); };

  const setUnits = async (u: Units) => {
    await api.patchProfile({ units: u });
    reloadAll();
  };

  return (
    <Screen title="Settings">
      <Card>
        <h3 className="font-semibold mb-3">Units</h3>
        <Segmented value={p.units} onChange={setUnits} options={[{ value: "mi", label: "Miles" }, { value: "km", label: "Kilometres" }]} />
      </Card>

      {plan.data && (
        <Card>
          <div className="flex items-baseline justify-between mb-2">
            <h3 className="font-semibold">Training paces</h3>
            <span className="text-xs text-slate-500">fitness {plan.data.vdot} · /{p.units}</span>
          </div>
          <div className="divide-y divide-line/60">
            {plan.data.paces.map((z) => (
              <div key={z.zone} className="flex py-2 text-sm">
                <span className="flex-1">{z.label}</span>
                <span className={`tabular ${ZONE_STYLE[z.zone]}`}>{z.fast}–{z.slow}</span>
              </div>
            ))}
          </div>
          {p.vdot_confidence === "low" && <p className="text-xs text-amber-300 mt-2">Based on an estimate. Enter a race or time-trial result below to firm these up.</p>}
        </Card>
      )}

      <RaceResult onSaved={reloadAll} />

      {preds.data && (
        <Card>
          <h3 className="font-semibold mb-2">Race predictions</h3>
          <div className="grid grid-cols-2 gap-2">
            {preds.data.map((x) => (
              <div key={x.distance} className="rounded-xl bg-panel-2 p-3">
                <div className="text-xs text-slate-400">{GOAL_LABEL[x.distance]}</div>
                <div className="font-semibold tabular">{x.time}</div>
                {x.disagree && x.riegel && <div className="text-[11px] text-slate-500">Riegel: {x.riegel}</div>}
              </div>
            ))}
          </div>
        </Card>
      )}

      <EditPlan profile={p} onSaved={() => { reloadAll(); navigate("/plan"); }} />

      {changes.data && changes.data.length > 0 && (
        <Card>
          <h3 className="font-semibold mb-2">Changes</h3>
          <ul className="space-y-2">
            {changes.data.slice(0, 10).map((c, i) => (
              <li key={i} className="text-sm">
                <div className="text-xs text-slate-500">{fmtDay(c.date)} · {c.what}</div>
                <div className="text-slate-300">{c.reason}</div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Button kind="danger" className="w-full" onClick={async () => { await api.logout(); onLoggedOut(); }}>Sign out</Button>
      <p className="text-center text-xs text-slate-600 pb-4">Training guidance, not medical advice. Back off on pain.</p>
    </Screen>
  );
}

function RaceResult({ onSaved }: { onSaved: () => void }) {
  const [distance, setDistance] = useState("5k");
  const [time, setTime] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.raceResult(distance, time.trim());
      setMsg(`Fitness ${r.old_vdot} → ${r.new_vdot}. Paces updated.`);
      setTime("");
      onSaved();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <h3 className="font-semibold mb-3">New race or time-trial result</h3>
      <div className="flex gap-2">
        <select className={`${inputCls} w-32`} value={distance} onChange={(e) => setDistance(e.target.value)}>
          <option value="1mi">1 mile</option><option value="5k">5K</option><option value="10k">10K</option>
          <option value="half">Half</option><option value="marathon">Marathon</option>
        </select>
        <input className={inputCls} placeholder="mm:ss or h:mm:ss" value={time} onChange={(e) => setTime(e.target.value)} />
      </div>
      <Button className="w-full mt-3" disabled={!/^\d{1,2}(:\d{2}){1,2}$/.test(time.trim()) || busy} onClick={save}>Update paces</Button>
      {msg && <p className="text-sm text-slate-300 mt-2">{msg}</p>}
    </Card>
  );
}

function EditPlan({ profile, onSaved }: { profile: Profile; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(() => fromProfile(profile));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setF(fromProfile(profile)), [profile]);
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));

  if (!open) {
    return (
      <Card>
        <h3 className="font-semibold mb-1">Plan & profile</h3>
        <p className="text-sm text-slate-400">
          {GOAL_LABEL[profile.goal]}{profile.race_date ? ` on ${fmtDay(profile.race_date, { month: "short", day: "numeric", year: "numeric" })}` : ""} ·
          {" "}{profile.runs_per_week} runs/week · long run {DAYS_LONG[profile.long_run_day]}
        </p>
        <Button kind="secondary" className="w-full mt-3" onClick={() => setOpen(true)}>Edit & regenerate plan</Button>
      </Card>
    );
  }

  const save = async () => {
    if (!confirm("Regenerate the plan? Upcoming workouts will be replaced.")) return;
    setBusy(true);
    setError(null);
    try {
      const race = f.goal !== "maintenance" && f.useDate;
      await api.regenerate({
        goal: f.goal, race_date: race ? f.raceDate : undefined, clear_race_date: !race,
        plan_weeks: race ? undefined : f.weeks, weekly: Number(f.weekly), longest_run: Number(f.longest),
        runs_per_week: f.runs, long_run_day: f.longDay, rest_days: f.restDays, experience: f.experience,
      });
      setOpen(false);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-4">
      <h3 className="font-semibold">Edit plan</h3>
      <Field label="Goal">
        <select className={inputCls} value={f.goal} onChange={(e) => set({ goal: e.target.value })}>
          {Object.entries(GOAL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      {f.goal !== "maintenance" && (
        <Segmented value={f.useDate ? "date" : "weeks"} onChange={(v) => set({ useDate: v === "date" })}
          options={[{ value: "date", label: "Race date" }, { value: "weeks", label: "Plan length" }]} />
      )}
      {f.goal !== "maintenance" && f.useDate ? (
        <Field label="Race date"><input type="date" className={inputCls} value={f.raceDate} onChange={(e) => set({ raceDate: e.target.value })} /></Field>
      ) : (
        <Field label={`Plan length: ${f.weeks} weeks`}>
          <input type="range" min={8} max={20} value={f.weeks} onChange={(e) => set({ weeks: Number(e.target.value) })} className="w-full accent-[#c6f432]" />
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label={`Weekly (${profile.units})`}><input inputMode="decimal" className={inputCls} value={f.weekly} onChange={(e) => set({ weekly: e.target.value })} /></Field>
        <Field label={`Longest run (${profile.units})`}><input inputMode="decimal" className={inputCls} value={f.longest} onChange={(e) => set({ longest: e.target.value })} /></Field>
      </div>
      <Field label="Experience">
        <Segmented value={f.experience} onChange={(v) => set({ experience: v })}
          options={[{ value: "beginner", label: "New" }, { value: "intermediate", label: "Some" }, { value: "advanced", label: "Lots" }]} />
      </Field>
      <Field label={`Runs per week: ${f.runs}`}>
        <input type="range" min={2} max={6} value={f.runs} onChange={(e) => set({ runs: Number(e.target.value) })} className="w-full accent-[#c6f432]" />
      </Field>
      <Field label="Long run day"><DayPicker value={[f.longDay]} onToggle={(d) => set({ longDay: d })} disabled={f.restDays} /></Field>
      <Field label="Rest days">
        <DayPicker value={f.restDays} disabled={[f.longDay]}
          onToggle={(d) => set({ restDays: f.restDays.includes(d) ? f.restDays.filter((x) => x !== d) : [...f.restDays, d] })} />
      </Field>
      {error && <p className="text-sm text-rose-300">{error}</p>}
      <div className="flex gap-2">
        <Button kind="secondary" onClick={() => setOpen(false)}>Cancel</Button>
        <Button className="flex-1" disabled={busy} onClick={save}>{busy ? "Regenerating…" : "Regenerate plan"}</Button>
      </div>
    </Card>
  );
}

function fromProfile(p: Profile) {
  return {
    goal: p.goal, useDate: !!p.race_date, raceDate: p.race_date ?? "", weeks: p.plan_weeks ?? 12,
    weekly: String(p.weekly), longest: String(p.longest_run), runs: p.runs_per_week, longDay: p.long_run_day,
    restDays: p.rest_days, experience: p.experience,
  };
}
