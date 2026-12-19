import { useState } from "react";
import { api } from "../api";
import { Icon, NOTE_ICON, NOTE_TONE } from "../components/Icon";
import { LogRunSheet } from "../components/LogRunSheet";
import { MoveSheet } from "../components/MoveSheet";
import { Shape } from "../components/Shape";
import { Steps } from "../components/Steps";
import { Button, ErrorBox, Note, Screen, Spinner } from "../components/ui";
import { CATEGORY_STYLE, fmtDay, parseDate, speedFromPace, todayStr } from "../format";
import { navigate } from "../router";
import { useAsync } from "../useAsync";
import { toast } from "../toast";

export function WorkoutDetail({ id }: { id: number }) {
  const w = useAsync(() => api.workout(id), [id]);
  const brief = useAsync(() => api.briefing(id), [id]);
  const plan = useAsync(api.plan);
  const profile = useAsync(api.profile);
  const changes = useAsync(api.changes);
  const [moveOpen, setMoveOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const back = { label: "Back", to: "/plan" };

  if (w.loading && !w.data) return <Screen back={back}><Spinner /></Screen>;
  if (w.error && !w.data) return <Screen back={back}><ErrorBox message={w.error} onRetry={w.reload} /></Screen>;
  const x = w.data!;
  const u = plan.data?.units ?? "mi";
  const week = plan.data?.weeks.find((wk) => wk.workouts.some((o) => o.id === x.id));
  const mins = Math.round(x.seconds / 60);
  const planned = x.status === "planned";
  const isFuture = x.date > todayStr();
  const recentPace = changes.data?.find((c) => ["Paces faster", "Paces eased", "Time trial", "New race result", "Paces held"].includes(c.what)
    && (parseDate(x.date).getTime() - parseDate(c.date).getTime()) / 864e5 < 14);
  const effort = x.category === "quality" ? "hard effort" : x.category === "long" ? "steady, easy" : x.category === "race" ? "race day" : "easy effort";

  return (
    <Screen back={back} tabs barTitle={x.title}>
      <div data-vt="hero" style={{ viewTransitionName: "hero" }} className="bg-bg space-y-4">
      <div className="flex justify-between items-center -mt-2">
        <p className={`cap ${CATEGORY_STYLE[x.category].text}`}>{CATEGORY_STYLE[x.category].label}{x.treadmill ? " · treadmill" : ""}</p>
        <p className="text-[13px] text-muted">{fmtDay(x.date)}</p>
      </div>
      <header>
        <h1 className="display text-[34px] font-black">{x.title}</h1>
        <p className="text-[15px] text-ink/80 mt-1.5">{x.distance} {u} · about {mins} min · {effort}</p>
      </header>
      </div>
      {x.steps && <Shape steps={x.steps} minutes={mins} label={`Workout shape for ${x.title}`} />}
      {x.main_pace && x.treadmill && <Note tone="thr">Treadmill: {x.main_pace.label.toLowerCase()} is {speedFromPace(x.main_pace.slow, u).split(" ")[0]}–{speedFromPace(x.main_pace.fast, u)}. Set a 1% incline.</Note>}

      <section aria-label="Steps" className="space-y-2 pt-2">
        <h2 className="display text-[22px]">Steps</h2>
        {x.steps && <Steps steps={x.steps} units={u} treadmill={!!x.treadmill} />}
      </section>
      {x.status === "planned" && brief.data && (
        <section aria-label="Coach's briefing" className="rounded-[14px] bg-surface p-4 space-y-3">
          <div>
            <p className="cap !text-accent-text">Coach's briefing</p>
            <h2 className="display text-[24px] mt-0.5">{brief.data.headline}</h2>
            <p className="text-[14px] text-ink/90 leading-snug mt-1">{brief.data.focus}</p>
          </div>
          {brief.data.points.length > 0 && (
            <ul className="space-y-2.5 border-t border-line pt-3">
              {brief.data.points.map((p, i) => (
                <li key={i} className="flex gap-2.5 text-[14px] leading-snug">
                  <span className={`w-5 shrink-0 pt-0.5 flex justify-center ${NOTE_TONE[p.tone]}`}><Icon name={NOTE_ICON[p.kind] ?? "check"} /></span>
                  <span className="text-ink/90">{p.text}</span>
                </li>
              ))}
            </ul>
          )}
          {brief.data.adjust && (
            <Button kind="secondary" className="w-full" onClick={() => navigate(brief.data!.adjust!.action === "ease" ? "/ease" : `/swap/${x.id}`)}>{brief.data.adjust.text}</Button>
          )}
        </section>
      )}
      {x.why && (
        <div className="rounded-xl bg-surface px-4 py-3">
          <p className="cap !text-accent-text">Why it matters</p>
          <p className="text-[14px] leading-snug mt-1 text-ink/90">{x.why}</p>
        </div>
      )}
      {x.description && <p className="text-sm text-muted">{x.description}</p>}
      {recentPace && planned && <Note>{recentPace.reason}</Note>}

      {x.run && (
        <button onClick={() => navigate(`/run/${x.run!.id}`)} className="w-full text-left rounded-[14px] bg-surface p-4">
          <p className="cap !text-good">{x.status === "completed" ? "Done" : "Partly done"}</p>
          <p className="text-[15px] font-semibold mt-1">{x.run.distance} {u} · {x.run.duration}{x.run.pace ? ` · ${x.run.pace}/${u}` : ""}</p>
          <p className="text-sm text-accent-text font-semibold mt-1">Run summary ›</p>
        </button>
      )}
      {x.status === "skipped" && <Note>Skipped, and not made up. <button className="font-bold underline" onClick={async () => { await api.unskip(x.id); void w.reload(); }}>Put it back</button></Note>}
      {x.status === "missed" && <Note tone="bad">Missed. <button className="font-bold underline" onClick={() => navigate("/missed")}>Decide what happens</button></Note>}

      {planned && x.category === "race" && <Button className="w-full" onClick={() => navigate("/race")}>Race plan</Button>}
      {planned && x.category !== "race" && (
        <div className="space-y-2.5 pt-1">
          {!isFuture && <Button className="w-full" onClick={() => navigate(`/play/${x.id}`)}><Icon name="bolt" /> Start workout</Button>}
          {!isFuture && <Button kind="secondary" className="w-full" onClick={() => setLogOpen(true)}>Log a run I already did</Button>}
          <div className="grid grid-cols-2 gap-2.5">
            <Button kind="secondary" onClick={() => navigate(`/swap/${x.id}`)}>Swap</Button>
            <Button kind="secondary" onClick={() => setMoveOpen(true)}>Move day</Button>
          </div>
          <Button kind="secondary" className="w-full" onClick={() => navigate("/ease")}>Ease off · sick or travelling</Button>
          <button className="w-full min-h-11 text-[15px] font-semibold text-muted" onClick={() => skip(x.id, x.title)}>Skip this workout</button>
        </div>
      )}

      {week && profile.data && (
        <MoveSheet workout={x} weekStart={week.start} weekWorkouts={week.workouts} restDays={profile.data.rest_days}
          open={moveOpen} onClose={() => setMoveOpen(false)} onMoved={() => void w.reload()} />
      )}
      <LogRunSheet open={logOpen} onClose={() => setLogOpen(false)} units={u} defaultDate={x.date}
        onLogged={(r) => { if (r.matched) navigate(`/workout/${r.matched.id}`, true); }} />
    </Screen>
  );
}

/** Skip without making it up; the toast can put it straight back. */
async function skip(id: number, title: string) {
  await api.skip(id);
  toast({ text: `${title} skipped`, undo: async () => { await api.unskip(id); toast({ text: "It's back on" }); } });
}
