import { parseTime, TimeWheel } from "../components/TimeWheel";
import { useEffect, useState } from "react";
import { api, type RacePlan as RP, type RaceRecord } from "../api";
import { Button, Choice, ErrorBox, Field, inputCls, Note, Screen, Segmented, Spinner } from "../components/ui";
import { fmtDay, GOAL_LABEL, parseDate } from "../format";
import { navigate } from "../router";

export function RacePlan() {
  const [mode, setMode] = useState<"goal" | "safe">("goal");
  const [strategy, setStrategy] = useState<"even" | "negative">("negative");
  const [plan, setPlan] = useState<RP | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [goalTime, setGoalTime] = useState<string | null>(null);
  useEffect(() => {
    api.profile().then((p) => {
      const gt = p.goal_time_s;
      if (gt) { const h = Math.floor(gt / 3600), m = Math.floor((gt % 3600) / 60), s = Math.round(gt % 60); setGoalTime(`${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`); }
    }).catch(() => undefined);
  }, []);
  useEffect(() => {
    let alive = true;
    api.racePlan(null, strategy).then((base) => {
      const target = mode === "safe" ? base.safe : goalTime ?? base.predicted;
      return api.racePlan(target, strategy);
    }).then((p) => alive && setPlan(p), (e) => alive && setError((e as Error).message));
    return () => { alive = false; };
  }, [mode, strategy, goalTime]);
  const back = { label: "Today", to: "/" };
  if (error) return <Screen back={back} title="Race plan"><ErrorBox message={error} /></Screen>;
  if (!plan) return <Screen back={back}><Spinner /></Screen>;
  const half = Math.ceil(plan.rows.length / 2);
  const raceSoon = !!plan.race_date && (parseDate(plan.race_date).getTime() - Date.now()) / 864e5 <= 16;
  const seg = { start: "text-easy-text", middle: "", finish: "text-accent-text", end: "text-accent-text" };
  return (
    <Screen back={back} cap={`${GOAL_LABEL[plan.goal]}${plan.race_date ? ` · ${fmtDay(plan.race_date, { month: "short", day: "numeric" })}` : ""}`} title="Race plan" tabs={false}>
      <div className="grid grid-cols-2 gap-2">
        <Choice on={mode === "goal"} onClick={() => setMode("goal")} title={<span className="display text-[24px]">{mode === "goal" ? plan.target : goalTime ?? plan.predicted}</span>} sub={goalTime ? "Your goal" : "Predicted"} />
        <Choice on={mode === "safe"} onClick={() => setMode("safe")} title={<span className="display text-[24px]">{plan.safe}</span>} sub="Safe start" />
      </div>
      <Segmented value={strategy} onChange={setStrategy} label="Pacing" options={[{ value: "even", label: "Even" }, { value: "negative", label: "Negative split" }]} />
      <section className="rounded-[14px] bg-surface p-4" aria-label="Splits">
        <p className="text-xs text-muted mb-2">Average {plan.avg_pace}/{plan.units}{strategy === "negative" ? " · first miles a touch slower, last ones faster" : ""}</p>
        <div className="grid grid-cols-2 gap-x-5 gap-y-1.5 text-[13px]">
          {[plan.rows.slice(0, half), plan.rows.slice(half)].map((col, c) => (
            <div key={c} className="space-y-1.5">
              {col.map((r) => (
                <div key={r.unit} className={`flex justify-between tabular ${seg[r.segment]}`}>
                  <span className="text-muted w-8">{r.unit}</span><span className="font-bold">{r.split}</span><span className="text-muted">{r.clock}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>
      <Note>{raceSoon
        ? "Taper time: short easy runs with strides. Write the splits on your hand or set your watch to these paces."
        : "Your pacing plan for race day. Your race-pace workouts are where you practise these splits."}</Note>
      <Button className="w-full" onClick={() => navigate("/race/result")}>Raced? Enter your result</Button>
    </Screen>
  );
}

const TYPICAL: Record<string, string> = { "1mi": "8:00", "5k": "27:00", "10k": "56:00", half: "1:59:00", marathon: "4:15:00" };
const hasTime = (t: string) => parseTime(t).some((x) => x > 0);

export function RaceResult() {
  const [distance, setDistance] = useState("half");
  const [time, setTime] = useState("1:59:00");
  const [rec, setRec] = useState<RaceRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [next, setNext] = useState("recover");
  useEffect(() => { api.plan().then((p) => { if (p.goal !== "maintenance") { setDistance(p.goal); setTime(TYPICAL[p.goal]); } }).catch(() => undefined); }, []);
  const save = async () => {
    setBusy(true); setError(null);
    try { setRec(await api.recordRace(distance, time.trim())); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const go = async () => {
    setBusy(true);
    try { await api.nextPlan(next); navigate("/plan", true); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <Screen back={{ label: "Back", to: "/race" }} cap="Race or time trial" title="How did it go?" tabs={false}>
      {!rec ? (
        <>
          <Field label="Distance">
              <select className={inputCls} value={distance} onChange={(e) => { setDistance(e.target.value); setTime(TYPICAL[e.target.value] ?? time); }}>
                <option value="1mi">1 mile</option><option value="5k">5K</option><option value="10k">10K</option><option value="half">Half</option><option value="marathon">Marathon</option>
              </select>
          </Field>
          <Field group label="Finish time"><TimeWheel label="Finish time" rows={3} value={time} onChange={setTime} /></Field>
          {error && <p className="text-sm text-bad-text">{error}</p>}
          <Button className="w-full" loading={busy} disabled={!hasTime(time) || busy} onClick={save}>Save result</Button>
          <p className="text-sm text-muted">A result resets your training paces straight away.</p>
        </>
      ) : (
        <>
          <section className="rounded-2xl bg-accent text-black p-4 flex justify-between items-center">
            <div>
              <p className="text-xs font-extrabold tracking-wider uppercase">{rec.beat_goal == null ? "Result saved" : rec.beat_goal ? "Goal beaten" : "Goal missed by"}</p>
              <p className="display text-[32px] mt-1">{rec.goal_diff ? `${rec.goal_diff}${rec.beat_goal ? " under" : ""}` : time}</p>
            </div>
            <div className="text-right">
              <p className="text-xs font-extrabold tracking-wider uppercase">Fitness</p>
              <p className="display text-[32px] mt-1">{rec.before} → {rec.after}</p>
            </div>
          </section>
          <h2 className="display text-[22px]">What's next</h2>
          <div className="space-y-2">
            {[["recover", "Recover first", "2 weeks of short easy runs, then steady training"], ["10k", "Train for a 10K", "10 weeks, faster speed work"],
              ["marathon", "Step up to a marathon", "18 weeks, longer long runs"], ["fit", "Just keep fit", "No race, steady running"]].map(([id, t, s]) => (
              <Choice key={id} on={next === id} onClick={() => setNext(id)} title={t} sub={s} right={id === "recover" ? <span className="cap !text-accent-text">Best</span> : undefined} />
            ))}
          </div>
          {error && <p className="text-sm text-bad-text">{error}</p>}
          <Button className="w-full" loading={busy} disabled={busy} onClick={go}>Build my next plan</Button>
          <Button kind="ghost" className="w-full" onClick={() => navigate("/", true)}>Not now</Button>
        </>
      )}
    </Screen>
  );
}
