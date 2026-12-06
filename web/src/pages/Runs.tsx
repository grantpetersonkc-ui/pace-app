import { useState } from "react";
import { api, type LogResult } from "../api";
import { Button, Card, ErrorBox, Screen, Spinner } from "../components/ui";
import { LogRunSheet } from "../components/LogRunSheet";
import { fmtDay, fmtDist } from "../format";
import { navigate } from "../router";
import { useAsync } from "../useAsync";
import { ResultCard } from "./Home";

export function Runs() {
  const runs = useAsync(api.runs);
  const profile = useAsync(api.profile);
  const [logOpen, setLogOpen] = useState(false);
  const [result, setResult] = useState<LogResult | null>(null);
  const units = profile.data?.units ?? "mi";

  const remove = async (id: number) => {
    if (!confirm("Delete this run? Its workout goes back to planned.")) return;
    await api.deleteRun(id);
  };

  return (
    <Screen title="Runs" right={<button onClick={() => setLogOpen(true)} className="text-accent min-h-11 pl-3 font-semibold">+ Log</button>}>
      {result && <ResultCard result={result} onClose={() => setResult(null)} />}
      {runs.loading && !runs.data ? <Spinner /> : runs.error && !runs.data ? <ErrorBox message={runs.error} onRetry={runs.reload} /> : (
        runs.data!.length === 0 ? (
          <Card>
            <h2 className="font-semibold mb-1">No runs yet</h2>
            <p className="text-sm text-slate-400">Log each run by hand or from a screenshot of your watch or running app. Logged runs check off workouts and tune your paces.</p>
            <Button className="w-full mt-3" onClick={() => setLogOpen(true)}>Log a run</Button>
          </Card>
        ) : (
          <Card>
            <ul className="divide-y divide-line/60">
              {runs.data!.map((r) => (
                <li key={r.id} className="py-3 flex items-center gap-3">
                  <button className="flex-1 text-left" disabled={!r.workout_id} onClick={() => r.workout_id && navigate(`/workout/${r.workout_id}`)}>
                    <div className="text-xs text-slate-500">{fmtDay(r.date)}{r.workout_title ? ` · ${r.workout_title}` : " · unplanned"}</div>
                    <div className="tabular">
                      <span className="font-semibold">{fmtDist(r.distance, units, 2)}</span>
                      <span className="text-slate-400"> · {r.duration}{r.pace ? ` · ${r.pace}/${units}` : ""}</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {[r.avg_hr ? `${Math.round(r.avg_hr)} bpm` : null, r.rpe ? `RPE ${r.rpe}` : null, r.feel,
                        r.hit === true ? "on target" : r.hit === false ? "off target" : null].filter(Boolean).join(" · ")}
                    </div>
                  </button>
                  <button aria-label="Delete run" onClick={() => void remove(r.id)} className="min-h-11 min-w-11 text-slate-500 active:text-rose-300">
                    <svg viewBox="0 0 24 24" className="h-5 w-5 mx-auto" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )
      )}
      <LogRunSheet open={logOpen} onClose={() => setLogOpen(false)} units={units} onLogged={setResult} />
    </Screen>
  );
}
