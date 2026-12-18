import { useState } from "react";
import { api, type Run, type RunInsights } from "../api";
import { Icon, NOTE_ICON, NOTE_TONE } from "../components/Icon";
import { LevelBadge } from "../components/LevelBadge";
import { TimeWheel } from "../components/TimeWheel";
import { toast } from "../toast";
import { CheckInSheet } from "../components/CheckIn";
import { Button, ErrorBox, Field, inputCls, Note, Screen, Sheet, Spinner, Stat } from "../components/ui";
import { CATEGORY_STYLE, FEEL_LABEL, fmtDay } from "../format";
import { navigate } from "../router";
import { useAsync } from "../useAsync";

export function RunSummary({ id }: { id: number }) {
  const runs = useAsync(api.runs);
  const shoes = useAsync(api.shoes);
  const run = runs.data?.find((r) => r.id === id) ?? null;
  const w = useAsync(() => (run?.workout_id ? api.workout(run.workout_id) : Promise.resolve(null)), [run?.workout_id]);
  const plan = useAsync(api.plan);
  const coach = useAsync(() => api.insights(id), [id, run?.rpe, run?.feel]);
  const pts = useAsync(api.points);
  const [checkOpen, setCheckOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const back = { label: "Runs", to: "/runs" };
  if (runs.loading && !runs.data) return <Screen back={back}><Spinner /></Screen>;
  if (runs.error) return <Screen back={back}><ErrorBox message={runs.error} /></Screen>;
  if (!run) return <Screen back={back} title="Run not found"><p className="text-muted">It may have been deleted.</p></Screen>;
  const u = plan.data?.units ?? "mi";
  const wk = w.data;
  const cat = wk?.category ?? "easy";
  return (
    <Screen back={back} tabs={false} barTitle={wk ? wk.title : "Unplanned run"}>
      <div data-vt="hero" style={{ viewTransitionName: "hero" }} className="bg-bg space-y-4 rounded-2xl">
      <div className="flex justify-between items-center -mt-2">
        <p className={`cap ${CATEGORY_STYLE[cat].text}`}>{wk ? (run.hit === false ? "Workout · off target" : "Run complete") : "Run"}</p>
        <p className="text-[13px] text-muted">{fmtDay(run.date)}{run.source === "screenshot" ? " · from screenshot" : ""}</p>
      </div>
      <h1 className="display text-[32px] font-black">{wk ? wk.title : "Unplanned run"}</h1>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Distance" value={run.distance} unit={u} />
        <Stat label="Time" value={run.duration} />
        <Stat label={run.avg_hr ? "Avg HR" : "Pace"} value={run.avg_hr ? Math.round(run.avg_hr) : run.pace ?? "–"} unit={run.avg_hr ? undefined : `/${u}`} />
      </div>
      </div>
      {((run.avg_hr && run.pace) || coach.data?.kcal) && (
        <p className="text-sm text-muted -mt-2">{[run.avg_hr && run.pace ? `Average pace ${run.pace}/${u}` : "", coach.data?.kcal ? `About ${coach.data.kcal} kcal burned` : ""].filter(Boolean).join(" · ")}</p>
      )}

      {wk && (
        <section className="rounded-[14px] bg-surface p-4 space-y-2">
          <div className="flex justify-between items-baseline">
            <h2 className="display text-[20px]">Planned vs done</h2>
          </div>
          <Bar label="Distance" planned={wk.distance} done={run.distance} unit={u} />
          {wk.main_pace && run.pace && (() => {
            const ps = (x: string) => { const [m, sec] = x.split(":").map(Number); return m * 60 + sec; };
            const r = ps(run.pace), f = ps(wk.main_pace.fast), sl = ps(wk.main_pace.slow);
            const where = r < f - 5 ? "faster" : r > sl + 5 ? "slower" : "in";
            return (
              <div className="flex justify-between items-baseline text-sm pt-1">
                <span className="text-muted">Pace</span>
                <span><b className="tabular">{run.pace}</b>/{u} <span className="text-muted">· target {wk.main_pace.fast}–{wk.main_pace.slow}</span>
                  <span className={`ml-1.5 font-bold ${where === "in" ? "text-good" : "text-thr-text"}`}>{where === "in" ? "✓ in range" : where === "faster" ? "faster" : "slower"}</span></span>
              </div>
            );
          })()}
          {run.avg_hr ? (
            <div className="flex justify-between items-baseline text-sm">
              <span className="text-muted">Average heart rate</span><span><b className="tabular">{Math.round(run.avg_hr)}</b> bpm</span>
            </div>
          ) : null}
          {run.hit != null && (
            <Note tone={run.hit ? "accent" : "thr"}>{run.hit ? "On target. That counts toward faster paces." : "Off target this time. One session doesn't change your paces; a pattern does."}</Note>
          )}
        </section>
      )}

      {coach.data && <CoachTake c={coach.data} />}

      {pts.data?.runs[String(run.id)] && (() => {
        const rp = pts.data!.runs[String(run.id)];
        return (
          <button onClick={() => navigate("/levels")} className="w-full text-left rounded-[14px] bg-surface p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="cap">Points earned</p>
              <span className="flex items-center gap-2 text-sm text-muted"><LevelBadge index={pts.data!.level.index} colour={pts.data!.level.colour} size={22} />{pts.data!.level.name} ›</span>
            </div>
            <p className="display text-[34px] leading-none text-accent-text">+{rp.points}</p>
            <ul className="space-y-1">
              {rp.items.map((it, i) => <li key={i} className="flex justify-between text-[13px]"><span className="text-ink/80">{it.label}</span><span className="tabular text-muted">+{it.pts}</span></li>)}
            </ul>
          </button>
        );
      })()}

      {run.rpe ? (
        <button onClick={() => setCheckOpen(true)} className="w-full rounded-[14px] bg-surface p-4 flex justify-between items-center text-left">
          <span className="text-sm text-ink/80">Your check-in</span>
          <span className="font-semibold">Effort {run.rpe}/10{run.feel ? ` · ${FEEL_LABEL[run.feel]}` : ""} <span className="text-accent-text text-sm ml-1">Edit</span></span>
        </button>
      ) : <Button className="w-full" onClick={() => setCheckOpen(true)}>How did it feel?</Button>}

      {shoes.data && shoes.data.length > 0 && (
        <Field label="Shoe">
          <select className={inputCls} defaultValue="" onChange={(e) => void api.setRunShoe(run.id, e.target.value ? Number(e.target.value) : null)}>
            <option value="">Keep the default</option>
            {shoes.data.filter((s) => !s.retired).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Button kind="secondary" onClick={() => setEditOpen(true)}>Edit run</Button>
        {wk ? <Button kind="secondary" onClick={() => navigate(`/workout/${wk.id}`)}>See the workout</Button> : <span />}
      </div>
      {confirmDelete ? (
        <div className="grid grid-cols-2 gap-2">
          <Button kind="secondary" onClick={() => setConfirmDelete(false)}>Keep it</Button>
          <Button kind="danger" loading={deleting} onClick={async () => {
            setDeleting(true);
            const snapshot = api.exportState();
            try { await api.deleteRun(run.id); } finally { setDeleting(false); }
            navigate("/runs", true);
            toast({ text: "Run deleted", undo: async () => { await api.importBackup(snapshot); toast({ text: "Run restored" }); } });
          }}>Delete run</Button>
        </div>
      ) : <Button kind="ghost" className="w-full !text-bad-text" onClick={() => setConfirmDelete(true)}>Delete this run</Button>}
      <CheckInSheet run={run} open={checkOpen} onClose={() => setCheckOpen(false)} />
      <EditRunSheet run={run} units={u} open={editOpen} onClose={() => setEditOpen(false)} />
    </Screen>
  );
}

function Bar({ label, planned, done, unit }: { label: string; planned: number; done: number; unit: string }) {
  const max = Math.max(planned, done, 0.1);
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-muted"><span>{label}</span><span>{done} of {planned} {unit}</span></div>
      <div className="relative h-3 rounded-full bg-raised overflow-hidden">
        <div className="grow-x absolute inset-y-0 left-0 bg-easy/40 rounded-full" style={{ width: `${(planned / max) * 100}%` }} />
        <div className="grow-x absolute inset-y-0 left-0 bg-accent rounded-full" style={{ width: `${(done / max) * 100}%` }} />
      </div>
    </div>
  );
}

const ICON = NOTE_ICON;
const TONE = NOTE_TONE;

/** Pace's read of the run: a headline, a few specific points, the week so far and what's next. */
function CoachTake({ c }: { c: RunInsights }) {
  return (
    <section aria-label="Coach's take" className="rounded-[14px] bg-surface p-4 space-y-3">
      <div>
        <p className="cap !text-accent-text">Coach's take</p>
        <h2 className={`display text-[24px] mt-0.5 ${c.tone === "good" ? "" : TONE[c.tone]}`}>{c.headline}</h2>
      </div>
      {c.points.length > 0 && (
        <ul className="space-y-2.5">
          {c.points.map((p, i) => (
            <li key={i} className="flex gap-2.5 text-[14px] leading-snug">
              <span className={`w-5 shrink-0 pt-0.5 flex justify-center ${TONE[p.tone]}`}><Icon name={ICON[p.kind] ?? "check"} /></span>
              <span className="text-ink/90">{p.text}</span>
            </li>
          ))}
        </ul>
      )}
      {c.week && (
        <div className="pt-1">
          <div className="flex justify-between text-xs text-muted mb-1"><span>Week {c.week.index}</span><span>{c.week.done} of {c.week.planned} {c.units}</span></div>
          <div className="h-2 rounded-full bg-raised overflow-hidden"><div className="grow-x h-full bg-accent rounded-full" style={{ width: `${Math.min(100, (c.week.done / Math.max(c.week.planned, 0.1)) * 100)}%` }} /></div>
        </div>
      )}
      {c.next && (
        <button onClick={() => navigate(`/workout/${c.next!.id}`)} className="w-full text-left rounded-xl bg-raised px-3.5 py-3 flex items-center gap-3">
          <span className={`w-1 self-stretch rounded ${CATEGORY_STYLE[c.next.category].bar}`} />
          <span className="flex-1 min-w-0">
            <span className="block text-[11px] text-muted font-semibold uppercase tracking-wider">{c.next_label ?? "Next"} · {fmtDay(c.next.date, { weekday: "short", month: "short", day: "numeric" })}</span>
            <span className="block text-[15px] font-semibold truncate">{c.next.title} · {c.next.distance} {c.units}</span>
            {c.next_tip && <span className="block text-[13px] text-muted mt-0.5">{c.next_tip}</span>}
          </span>
          <span className="text-muted">›</span>
        </button>
      )}
    </section>
  );
}

function EditRunSheet({ run, units, open, onClose }: { run: Run; units: string; open: boolean; onClose: () => void }) {
  const [date, setDate] = useState(run.date);
  const [distance, setDistance] = useState(String(run.distance));
  const [duration, setDuration] = useState(run.duration);
  const [hr, setHr] = useState(run.avg_hr ? String(Math.round(run.avg_hr)) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true); setError(null);
    try {
      const out = await api.editRun(run.id, { date, distance: Number(distance), duration, avg_hr: hr ? Number(hr) : undefined });
      toast({ text: "Run updated" });
      onClose();
      navigate(`/run/${out.run_id}`, true);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Edit run">
      <div className="space-y-4">
        <Field label="Date"><input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={`Distance (${units})`}><input inputMode="decimal" className={inputCls} value={distance} onChange={(e) => setDistance(e.target.value)} /></Field>
        <Field group label="Time"><TimeWheel label="Run time" rows={3} value={duration} onChange={setDuration} /></Field>
        <Field label="Avg heart rate (optional)"><input inputMode="numeric" className={inputCls} placeholder="bpm" value={hr} onChange={(e) => setHr(e.target.value)} /></Field>
        <p className="text-xs text-muted">Saving re-matches the run to your plan. Your check-in and shoe stay.</p>
        {error && <p className="text-sm text-bad-text">{error}</p>}
        <Button className="w-full" loading={busy} disabled={busy || !(Number(distance) > 0)} onClick={save}>Save changes</Button>
      </div>
    </Sheet>
  );
}
