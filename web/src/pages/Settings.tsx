import { useState } from "react";
import { api, type Profile, type Units } from "../api";
import { Button, Card, DayPicker, ErrorBox, Field, inputCls, LinkRow, Note, Screen, Segmented, Sheet, Spinner } from "../components/ui";
import { DAYS_LONG, GOAL_LABEL, plural, ZONE_STYLE } from "../format";
import { getName, getTheme, lastBackup, markBackedUp, setName, setTheme, setTourPending, type Theme } from "../prefs";
import { navigate } from "../router";
import { downloadBackup } from "../storage";
import { useAsync } from "../useAsync";
import { useCloud } from "../cloud";

export function Settings() {
  const cloud = useCloud();
  const installed = document.documentElement.classList.contains("standalone");
  const profile = useAsync(api.profile);
  const plan = useAsync(api.plan);
  const shoes = useAsync(api.shoes);
  const [theme, setThemeState] = useState<Theme>(getTheme());
  const [name, setNameState] = useState(getName());
  const [schedOpen, setSchedOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  if (profile.loading && !profile.data) return <Screen title="Settings"><Spinner /></Screen>;
  if (profile.error && !profile.data) return <Screen title="Settings"><ErrorBox message={profile.error} onRetry={profile.reload} /></Screen>;
  const p = profile.data!;
  const worn = (shoes.data ?? []).filter((s) => s.status === "replace" && !s.retired).length;
  const rest = p.rest_days.map((d) => DAYS_LONG[d].slice(0, 3)).join(", ") || "None";
  return (
    <Screen title="Settings">
      {cloud.status !== "off" && (
        <Card className="!py-1">
          <LinkRow to="/account" right={cloud.user ? (cloud.user.email ?? "Signed in") : "Sign in"}>{cloud.user ? "Account & backup" : "Back up & sync"}</LinkRow>
        </Card>
      )}
      <Card className="!py-1">
        <LinkRow to="/goal" right={`${GOAL_LABEL[p.goal]}${p.race_date ? "" : ""}`}>Goal</LinkRow>
        <button onClick={() => setSchedOpen(true)} className="w-full flex items-center justify-between min-h-12 text-[15px] border-b border-line">
          <span>Schedule</span><span className="text-muted">{plural(p.runs_per_week, "run")} · long {DAYS_LONG[p.long_run_day].slice(0, 3)} ›</span>
        </button>
        <button onClick={() => setSchedOpen(true)} className="w-full flex items-center justify-between min-h-12 text-[15px] border-b border-line">
          <span>Rest days</span><span className="text-muted">{rest} ›</span>
        </button>
        <LinkRow to="/about" right={aboutSummary(p)}>About you</LinkRow>
        <LinkRow to="/race/result" right={plan.data ? `Fitness ${plan.data.vdot}` : undefined}>Enter a race result</LinkRow>
        <LinkRow to="/shoes" right={worn ? <span className="text-thr-text">{worn} need replacing</span> : `${shoes.data?.length ?? 0} pairs`}>Shoes</LinkRow>
      </Card>

      {plan.data && (
        <Card>
          <div className="flex items-baseline justify-between mb-1">
            <h2 className="display text-[22px]">Training paces</h2>
            <span className="text-xs text-muted">per {p.units}</span>
          </div>
          {plan.data.paces.filter((z) => z.zone !== "R").map((z) => (
            <div key={z.zone} className="flex py-2 text-[15px] border-b border-line last:border-0">
              <span className="flex-1">{z.label}</span><span className={`display text-[18px] tabular ${ZONE_STYLE[z.zone]}`}>{z.fast}–{z.slow}</span>
            </div>
          ))}
          {p.vdot_confidence === "low" && <p className="text-xs text-thr-text mt-2">Based on an estimate. A race or time-trial result firms these up.</p>}
        </Card>
      )}

      <Card className="space-y-4">
        <Field group label="Theme">
          <Segmented value={theme} label="Theme" onChange={(t) => { setTheme(t); setThemeState(t); if (t === "auto") location.reload(); }}
            options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "auto", label: "Auto" }]} />
        </Field>
        <Field group label="Units">
          <Segmented value={p.units} label="Units" onChange={(u: Units) => void api.setUnits(u)} options={[{ value: "mi", label: "Miles" }, { value: "km", label: "Kilometres" }]} />
        </Field>
        <Field label="Name on Today">
          <input className={inputCls} value={name} placeholder="Optional" onChange={(e) => { setNameState(e.target.value); setName(e.target.value); }} />
        </Field>
      </Card>

      <Card className="!py-1">
        <button onClick={() => setBackupOpen(true)} className="w-full flex items-center justify-between min-h-12 text-[15px] border-b border-line"><span>Backup and restore</span><span className="text-muted">›</span></button>
        <button onClick={() => { setTourPending(true); navigate("/"); }} className="w-full flex items-center justify-between min-h-12 text-[15px] border-b border-line"><span>Take the tour</span><span className="text-muted">›</span></button>
        {!installed && <LinkRow to="/install">Add Pace to your Home Screen</LinkRow>}
      </Card>

      <p className="text-center text-xs text-dim pb-2">Your data stays on this phone. Training guidance, not medical advice; back off on pain.</p>
      <ScheduleSheet open={schedOpen} profile={p} onClose={() => setSchedOpen(false)} />
      <BackupSheet open={backupOpen} onClose={() => setBackupOpen(false)} />
    </Screen>
  );
}

function ScheduleSheet({ open, profile, onClose }: { open: boolean; profile: Profile; onClose: () => void }) {
  const [runs, setRuns] = useState(profile.runs_per_week);
  const [days, setDays] = useState(() => [0, 1, 2, 3, 4, 5, 6].filter((d) => !profile.rest_days.includes(d)));
  const [longDay, setLongDay] = useState(profile.long_run_day);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setError(null);
    try {
      await api.regenerate({ runs_per_week: runs, long_run_day: longDay, rest_days: [0, 1, 2, 3, 4, 5, 6].filter((d) => !days.includes(d)) });
      onClose(); navigate("/plan");
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Schedule">
      <div className="space-y-5">
        <Field group label="Runs per week">
          <div className="grid grid-cols-5 gap-2">
            {[2, 3, 4, 5, 6].map((n) => (
              <button key={n} aria-pressed={runs === n} disabled={n > days.length} onClick={() => setRuns(n)}
                className={`h-12 rounded-[10px] border display text-[22px] disabled:opacity-30 ${runs === n ? "border-accent bg-accent-tint text-accent-text" : "border-line bg-surface"}`}>{n}</button>
            ))}
          </div>
        </Field>
        <Field group label="Days you can run"><DayPicker value={days} onToggle={(d) => setDays(days.includes(d) ? (d === longDay ? days : days.filter((x) => x !== d)) : [...days, d].sort())} /></Field>
        <Field group label="Long run day"><DayPicker value={[longDay]} tone="long" onToggle={(d) => { setLongDay(d); if (!days.includes(d)) setDays([...days, d].sort()); }} /></Field>
        <Note tone="thr">Saving rebuilds upcoming workouts from next Monday.</Note>
        {error && <p className="text-sm text-bad-text">{error}</p>}
        <Button className="w-full" loading={busy} disabled={busy || days.length < runs} onClick={save}>Save and rebuild plan</Button>
      </div>
    </Sheet>
  );
}

function BackupSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [paste, setPaste] = useState("");
  const [reset, setReset] = useState(false);
  const restore = async (text: string) => {
    try { await api.importBackup(JSON.parse(text)); setMsg("Restored."); }
    catch (e) { setMsg(`Couldn't restore: ${(e as Error).message}`); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Backup">
      <div className="space-y-4">
        <p className="text-sm text-muted">Everything lives on this phone. Last backup: <b className="text-ink">{lastBackup() ? new Date(lastBackup()!).toLocaleDateString() : "never"}</b>. Keep a backup before deleting the app or switching phones.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button kind="secondary" onClick={() => { try { downloadBackup(api.exportState()); markBackedUp(); setMsg("Backup saved."); } catch { setMsg("Downloads are blocked here: use Copy."); } }}>Save file</Button>
          <Button kind="secondary" onClick={async () => {
            try { await navigator.clipboard.writeText(JSON.stringify(api.exportState())); markBackedUp(); setMsg("Backup copied. Paste it into Notes or a file."); }
            catch { setMsg("Couldn't copy here."); }
          }}>Copy</Button>
        </div>
        <label className="block">
          <span className="cap block mb-2">Restore from a file</span>
          <input type="file" accept="application/json,.json" className="text-sm" onChange={async (e) => { const f = e.target.files?.[0]; if (f) await restore(await f.text()); }} />
        </label>
        <Field label="Or paste a backup">
          <textarea className={`${inputCls} min-h-20 py-2 font-mono text-xs`} value={paste} onChange={(e) => setPaste(e.target.value)} />
        </Field>
        <Button kind="secondary" className="w-full" disabled={!paste.trim()} onClick={() => void restore(paste)}>Restore pasted backup</Button>
        {msg && <Note>{msg}</Note>}
        <div className="border-t border-line pt-4">
          {reset ? (
            <div className="grid grid-cols-2 gap-2">
              <Button kind="secondary" onClick={() => setReset(false)}>Keep my data</Button>
              <Button kind="danger" onClick={async () => { await api.reset(); onClose(); navigate("/", true); }}>Erase everything</Button>
            </div>
          ) : <Button kind="ghost" className="w-full !text-bad-text" onClick={() => setReset(true)}>Start over</Button>}
        </div>
      </div>
    </Sheet>
  );
}

/** "Age 34 · 1 injury", or "Not set". */
function aboutSummary(p: { age?: number | null; injuries?: string[]; injured_now?: boolean }) {
  const bits = [p.age ? `Age ${p.age}` : "", p.injuries?.length ? `${p.injuries.length} ${p.injuries.length === 1 ? "injury" : "injuries"}` : "", p.injured_now ? "sore now" : ""].filter(Boolean);
  return bits.length ? bits.join(" · ") : "Not set";
}
