import { parseTime, TimeWheel } from "../components/TimeWheel";
import { useEffect, useState } from "react";
import { api, type GoalPreview, type Profile } from "../api";
import { Button, Field, inputCls, Screen, Spinner } from "../components/ui";
import { fmtDay, GOAL_LABEL } from "../format";
import { navigate } from "../router";

const GOAL_TYPICAL: Record<string, string> = { "5k": "25:00", "10k": "52:00", half: "1:55:00", marathon: "4:00:00" };

export function EditGoal() {
  const [p, setP] = useState<Profile | null>(null);
  const [goal, setGoal] = useState("half");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [pv, setPv] = useState<GoalPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.profile().then((x) => { setP(x); setGoal(x.goal); setDate(x.race_date ?? ""); }); }, []);
  const changes = { goal, race_date: goal === "maintenance" ? null : date || null, goal_time: parseTime(time).some((x) => x > 0) ? time : null };
  useEffect(() => {
    if (!p) return;
    let alive = true;
    api.goalPreview(changes).then((r) => alive && setPv(r), () => alive && setPv(null));
    return () => { alive = false; };
  }, [goal, date, time, p]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return <Screen back={{ label: "Back", to: "/plan/all" }}><Spinner /></Screen>;
  const save = async () => {
    setBusy(true); setError(null);
    try { await api.setGoal({ ...changes, clear_race_date: goal === "maintenance" }); navigate("/plan", true); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <Screen back={{ label: "Full plan", to: "/plan/all" }} title="Change your goal" tabs={false}>
      <div className="rounded-xl bg-surface px-4 py-3 flex justify-between text-sm">
        <span className="text-muted">Now</span>
        <span className="font-semibold">{GOAL_LABEL[p.goal]}{p.race_date ? ` · ${fmtDay(p.race_date, { month: "short", day: "numeric" })}` : ""}</span>
      </div>
      <Field group label="Distance">
        <div className="grid grid-cols-5 gap-2">
          {["5k", "10k", "half", "marathon", "maintenance"].map((g) => (
            <button key={g} aria-pressed={goal === g} onClick={() => setGoal(g)}
              className={`h-11 rounded-[10px] border display text-[17px] ${goal === g ? "border-accent bg-accent-tint text-accent-text" : "border-line bg-surface"}`}>
              {{ "5k": "5K", "10k": "10K", half: "Half", marathon: "Full", maintenance: "Fit" }[g]}
            </button>
          ))}
        </div>
      </Field>
      {goal !== "maintenance" && (
        <div className="space-y-4">
          <Field label="Race date"><input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <div className="space-y-2">
            <button aria-pressed={!!time} onClick={() => setTime(time ? "" : GOAL_TYPICAL[goal] ?? "1:00:00")}
              className="w-full flex justify-between items-center min-h-11 text-[15px]">
              <span className="cap">Goal time (optional)</span>
              <span className={`h-7 w-12 rounded-full p-0.5 transition ${time ? "bg-accent" : "bg-raised"}`}><span className={`block h-6 w-6 rounded-full bg-white transition ${time ? "translate-x-5" : ""}`} /></span>
            </button>
            {time && <TimeWheel label="Goal time" value={time} onChange={setTime} />}
          </div>
        </div>
      )}
      {pv && pv.notes.length > 0 && !pv.unchanged && (
        <section className="rounded-[14px] bg-surface p-4 space-y-2.5">
          <h2 className="display text-[22px]">What changes</h2>
          {pv.notes.map((n, i) => <p key={i} className={`flex gap-2.5 text-sm leading-snug ${n.ok ? "" : "text-thr-text"}`}><span className="font-black">{n.ok ? "✓" : "!"}</span>{n.text}</p>)}
        </section>
      )}
      {error && <p className="text-sm text-bad-text">{error}</p>}
      <Button className="w-full" kind={pv?.unchanged ? "secondary" : "primary"} loading={busy} disabled={busy || !!pv?.unchanged || (goal !== "maintenance" && !date)} onClick={save}>{pv?.unchanged ? "No changes yet" : "Update plan"}</Button>
      {!pv?.unchanged && <p className="text-xs text-muted">Upcoming workouts are rebuilt from next Monday. Runs you've logged stay.</p>}
    </Screen>
  );
}
