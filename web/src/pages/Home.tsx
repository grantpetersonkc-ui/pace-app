import { CountUp } from "../components/CountUp";
import { useState } from "react";
import { api, type Prediction, type Run } from "../api";
import { CheckInSheet } from "../components/CheckIn";
import { LogRunSheet } from "../components/LogRunSheet";
import { Shape } from "../components/Shape";
import { WeekCalendar } from "../components/WeekCalendar";
import { LevelBadge } from "../components/LevelBadge";
import { TODAY_TOUR, Tour } from "../components/Tour";
import { backupSnoozed, lastBackup, markBackedUp, setTourPending, snoozeBackup, tourPending } from "../prefs";
import { downloadBackup } from "../storage";
import { Button, Chip, ErrorBox, Spinner } from "../components/ui";
import { CATEGORY_STYLE, FEEL_LABEL, fmtDay, GOAL_LABEL, parseDate } from "../format";
import { recapSeen } from "../prefs";
import { navigate } from "../router";
import { toast } from "../toast";
import { useAsync } from "../useAsync";

export function Home() {
  const t = useAsync(api.today);
  const missed = useAsync(api.missed);
  const preds = useAsync(api.predictions);
  const series = useAsync(api.series);
  const [logOpen, setLogOpen] = useState(false);
  const [checkOpen, setCheckOpen] = useState(false);
  const [logDate, setLogDate] = useState<string | undefined>(undefined);
  const plan = useAsync(api.plan);
  const runs = useAsync(api.runs);
  const pts = useAsync(api.points);
  const [selRaw, setSel] = useState<string | null>(null);
  const [touring, setTouring] = useState(tourPending);
  const [backupTick, setBackupTick] = useState(0);
  // full detail (steps, run) for a day other than today
  const selId = selRaw ? plan.data?.weeks.flatMap((x) => x.workouts).find((x) => x.date === selRaw)?.id ?? null : null;
  const selDetail = useAsync(() => (selId ? api.workout(selId) : Promise.resolve(null)), [selId]);
  const briefId = selId ?? t.data?.workout?.id ?? null;
  const brief = useAsync(() => (briefId ? api.briefing(briefId) : Promise.resolve(null)), [briefId]);

  if (t.loading && !t.data) return <div className="pt-safe"><Spinner label="Loading today" /></div>;
  if (t.error && !t.data) return <div className="p-5 pt-safe"><ErrorBox message={t.error} onRetry={t.reload} /></div>;
  const d = t.data!;
  const u = d.units;
  const w = d.workout;
  const pred: Prediction | undefined = d.race ? preds.data?.find((p) => p.distance === d.race!.goal) : undefined;
  const finishedWeeks = (series.data ?? []).filter((s) => !s.current && parseDate(s.start) < parseDate(d.today));
  const lastWeek = finishedWeeks[finishedWeeks.length - 1];
  // offer last week's recap for the first few days of the new week only
  const recapFresh = lastWeek ? parseDate(d.today).getTime() - parseDate(lastWeek.start).getTime() < 10 * 864e5 : false;
  const showRecap = lastWeek && recapFresh && lastWeek.index > recapSeen() && (lastWeek.done ?? 0) > 0;
  const sel = selRaw ?? d.today;
  const isToday = sel === d.today;
  const allW = plan.data?.weeks.flatMap((x) => x.workouts) ?? [];
  const selPlanned = isToday ? w : allW.find((x) => x.date === sel) ?? null;
  const dayW = isToday ? w : selDetail.data && selPlanned && selDetail.data.id === selPlanned.id ? selDetail.data : null;
  const beforePlan = !!plan.data?.begins && sel < plan.data.begins;
  // every run logged on the selected day; the one matched to the planned workout shows in its card
  const dayRuns = (runs.data ?? []).filter((r) => r.date === sel && r.id !== dayW?.run?.id).sort((a, b) => a.id - b.id);
  const runDays = new Set((runs.data ?? []).map((r) => r.date));
  // nudge a backup two weeks after the first run, then every two weeks
  void backupTick;
  const firstRun = (runs.data ?? []).reduce<string | null>((m, r) => (!m || r.date < m ? r.date : m), null);
  const since = lastBackup() ?? (firstRun ? parseDate(firstRun).getTime() : null);
  const needsBackup = !!since && Date.now() - since > 14 * 864e5 && !backupSnoozed();
  const standalone = typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
  const upcoming = allW.filter((x) => x.date > d.today && x.status === "planned").sort((a, b2) => a.date.localeCompare(b2.date)).slice(0, 3);

  return (
    <div className="min-h-dvh pl-safe pr-safe pb-20">
      <div className="sticky top-0 z-30 px-5 max-w-xl mx-auto">
        <WeekCalendar plan={plan.data} series={series.data} today={d.today} selected={sel} onSelect={setSel} runDays={runDays}
          left={<button onClick={() => navigate("/levels")} aria-label={pts.data ? `Level ${pts.data.level.index}, ${pts.data.level.name}. ${pts.data.total} points` : "Levels"} className="h-10 w-10 -ml-1 flex items-center justify-center">
            {pts.data ? <LevelBadge index={pts.data.level.index} colour={pts.data.level.colour} size={38} progress={pts.data.level.progress} /> : <span className="h-8 w-8 rounded-full bg-raised" />}
          </button>}
          right={<button onClick={() => { setLogDate(undefined); setLogOpen(true); }} data-tour="log" aria-label="Log a run" className="h-10 w-10 -mr-2 flex items-center justify-center text-ink">
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg></button>} />
      </div>
      <main className="px-5 pt-3 max-w-xl mx-auto space-y-3.5 stagger">
        {d.race && d.race.days >= 0 && (
          <div className="flex pt-1">
            <Chip onClick={() => navigate("/race")}><b className="text-accent-text">{d.race.days} days</b> to your {GOAL_LABEL[d.race.goal].toLowerCase().replace(/(\d)k\b/, "$1K")}{pred ? <span className="text-muted"> · predicted {pred.time}</span> : null}</Chip>
          </div>
        )}

        {d.unlogged && (
          <section aria-label="Yesterday" className="rounded-[14px] bg-surface border border-line p-4 space-y-3">
            <div className="flex items-center gap-3">
              <span className={`w-1 self-stretch rounded ${CATEGORY_STYLE[d.unlogged.category].bar}`} />
              <div className="flex-1">
                <p className="cap">Yesterday</p>
                <p className="text-[15px] font-semibold mt-0.5">Did you run {fmtDay(d.unlogged.date, { weekday: "long" })}'s {d.unlogged.title.toLowerCase()}?</p>
                <p className="text-sm text-muted">{d.unlogged.distance} {u} planned</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button kind="secondary" onClick={async () => { await api.skip(d.unlogged!.id); toast({ text: "Marked as skipped. No catching up needed." }); }}>Skipped it</Button>
              <Button onClick={() => { setLogDate(d.unlogged!.date); setLogOpen(true); }}>Log it</Button>
            </div>
          </section>
        )}

        {d.checkin && (
          <button onClick={() => setCheckOpen(true)} className="w-full text-left rounded-[14px] border border-accent bg-accent-tint p-4">
            <p className="cap !text-accent-text">Check in</p>
            <p className="text-[15px] font-semibold mt-1">How did your {fmtDay(d.checkin.date, { weekday: "long" })} run feel?</p>
            <p className="text-sm text-muted">Effort and feel decide when your paces change.</p>
          </button>
        )}

        {needsBackup && (
          <section aria-label="Back up" className="rounded-[14px] bg-surface border border-line p-4 space-y-3">
            <div>
              <p className="cap">Keep your runs safe</p>
              <p className="text-[15px] font-semibold mt-1">{lastBackup() ? "It's been a while since your last backup" : "You haven't backed up yet"}</p>
              <p className="text-sm text-muted mt-0.5">Your runs live only on this phone{standalone ? "" : ", and Safari can clear websites you don't visit for a while. Adding Pace to your Home Screen helps too"}.</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button kind="secondary" onClick={() => { snoozeBackup(); setBackupTick((n) => n + 1); }}>Later</Button>
              <Button onClick={async () => {
                let embedded = true;
                try { embedded = window.top !== window; } catch { /* cross-origin */ }
                try { if (embedded) throw new Error("downloads blocked"); downloadBackup(api.exportState()); markBackedUp(); toast({ text: "Backup saved" }); }
                catch {
                  try { await navigator.clipboard.writeText(JSON.stringify(api.exportState())); markBackedUp(); toast({ text: "Backup copied. Paste it into Notes or a file." }); }
                  catch { navigate("/settings"); }
                }
                setBackupTick((n) => n + 1);
              }}>Back up now</Button>
            </div>
          </section>
        )}

        {missed.data && (
          <button onClick={() => navigate("/missed")} className="w-full text-left rounded-[14px] bg-surface border border-line p-4">
            <p className="cap">Missed</p>
            <p className="text-[15px] font-semibold mt-1">{missed.data.count > 1
              ? `You missed ${missed.data.count} runs: ${[missed.data.workout, ...missed.data.others].sort((a, b) => a.date.localeCompare(b.date)).map((x) => fmtDay(x.date, { weekday: "short" })).join(", ")}`
              : `You missed ${fmtDay(missed.data.workout.date, { weekday: "long" })}'s ${missed.data.workout.title.toLowerCase()}`}</p>
            <p className="text-sm text-accent-text font-semibold mt-1">Decide what happens ›</p>
          </button>
        )}

        <section data-tour="today" aria-label={isToday ? "Today" : "Selected day"} className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="display text-[26px] font-black truncate">{isToday ? "Today" : fmtDay(sel, { weekday: "short", month: "short", day: "numeric" })}</h2>
            {!isToday && <button onClick={() => setSel(d.today)} className="text-sm font-bold text-accent-text min-h-11 whitespace-nowrap">Back to today</button>}
          </div>
          <div key={sel} className="pg-fade">
            {dayW ? (dayW.status === "planned" ? (
              <section className={`rounded-2xl p-4 space-y-3 ${isToday ? "bg-accent text-black" : "bg-surface"}`}>
                <div className={`flex justify-between text-xs font-extrabold tracking-[.12em] uppercase ${isToday ? "" : CATEGORY_STYLE[dayW.category].text}`}>
                  <span>{CATEGORY_STYLE[dayW.category].label}</span>
                  {dayW.moved && <span>Moved</span>}
                </div>
                <div className="flex items-end gap-4">
                  <p className="display font-black text-[64px] [@media(max-height:700px)]:text-[48px] leading-[0.82] tracking-tight"><CountUp value={dayW.distance} decimals={1} /><span className="text-[22px] tracking-normal"> {u.toUpperCase()}</span></p>
                  <p className="display text-[20px] mb-0.5">~{Math.round(dayW.seconds / 60)}<span className="text-[13px]"> MIN</span></p>
                </div>
                <h3 className="display text-[22px]">{dayW.title}</h3>
                {dayW.steps && <div className="[@media(max-height:700px)]:hidden"><Shape steps={dayW.steps} minutes={Math.round(dayW.seconds / 60)} onAccent={isToday} label={`Workout shape for ${dayW.title}`} /></div>}
                {dayW.main_pace && <p className={`text-sm font-bold ${isToday ? "" : "text-ink/80"}`}>{dayW.main_pace.label} {dayW.main_pace.fast}–{dayW.main_pace.slow} /{u}</p>}
                {brief.data && brief.data.headline && (
                  <p className={`text-[13px] leading-snug ${isToday ? "text-black/80" : "text-ink/75"}`}>
                    <b>Coach:</b> {brief.data.adjust ? brief.data.points.find((p) => p.tone !== "good")?.text ?? brief.data.focus : brief.data.focus}
                  </p>
                )}
                <button onClick={() => navigate(`/workout/${dayW.id}`)} className={`w-full min-h-12 rounded-[10px] display text-[20px] flex items-center justify-center gap-2 ${isToday ? "bg-black text-white" : "bg-accent text-black"}`}>
                  View workout <span aria-hidden="true">→</span>
                </button>
              </section>
            ) : (
              dayW.run ? (
                <RunCard run={dayW.run} u={u} label={dayW.status === "partial" ? "Partly done" : "Done"} title={dayW.title} bar={CATEGORY_STYLE[dayW.category].bar} />
              ) : (
              <section className="rounded-2xl bg-surface p-5 space-y-2">
                <p className={`cap ${dayW.status === "missed" ? "!text-bad-text" : dayW.status === "skipped" ? "" : "!text-good"}`}>{dayW.status === "missed" ? "Missed" : dayW.status === "skipped" ? "Skipped" : "Done"}</p>
                <h3 className="display text-[30px]">{dayW.title}</h3>
                <p className="text-sm text-muted">{dayW.distance} {u} planned</p>
                <Button kind="secondary" className="w-full" onClick={() => navigate(`/workout/${dayW.id}`)}>See workout</Button>
              </section>
              )
            )) : selPlanned && !dayW ? (
              <div className="rounded-2xl bg-surface p-5"><Spinner /></div>
            ) : dayRuns.length > 0 ? null : (
              <section className="rounded-2xl bg-surface px-4 py-3.5 flex items-center gap-3.5">
                <span aria-hidden="true" className="h-11 w-11 shrink-0 rounded-full bg-raised flex items-center justify-center text-muted">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
                </span>
                <div className="flex-1 min-w-0">
                  <p className="display text-[24px] leading-none">{beforePlan ? "Before your plan" : "Rest day"}</p>
                  <p className="text-[13px] text-muted mt-1">{beforePlan ? "Run easy if you like; it still counts toward your fitness." : "Recovery is when the training sinks in."}</p>
                </div>
                {sel <= d.today && <button onClick={() => { setLogDate(sel === d.today ? undefined : sel); setLogOpen(true); }} className="text-[13px] font-bold text-accent-text min-h-11 whitespace-nowrap">Ran? Log it</button>}
              </section>
            )}
            {dayRuns.length > 0 && (
              <div className={`space-y-2.5 ${dayW ? "mt-2.5" : ""}`}>
                {dayRuns.map((r) => (
                  <RunCard key={r.id} run={r} u={u} label={dayW ? "Extra run" : beforePlan ? "Before your plan" : selPlanned ? "Logged" : "Rest-day run"}
                    title={dayW ? "Extra miles" : "Logged run"} note={!dayW ? "Counts toward your fitness and weekly miles." : undefined} />
                ))}
              </div>
            )}
          </div>
        </section>

        {upcoming.length > 0 && (
          <section data-tour="upcoming" aria-label="Upcoming" className="space-y-2">
            <div className="flex items-baseline justify-between">
              <h2 className="display text-[22px] font-black">Upcoming</h2>
              <button onClick={() => navigate("/plan")} className="text-sm font-bold text-accent-text min-h-11 whitespace-nowrap">View week ›</button>
            </div>
            <div className="rounded-2xl bg-surface px-4">
              {upcoming.map((x) => (
                <button key={x.id} onClick={() => navigate(`/workout/${x.id}`)} className="no-press w-full flex items-center gap-3.5 min-h-[58px] border-b border-line last:border-0 text-left">
                  <span className="w-14 text-sm text-muted">{fmtDay(x.date, { weekday: "short" })} {parseDate(x.date).getDate()}</span>
                  <span className={`h-3 w-3 rounded-full ${CATEGORY_STYLE[x.category].bar}`} />
                  <span className="flex-1 font-semibold truncate">{x.title}</span>
                  <span className="text-sm tabular">{x.distance} {u}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {showRecap && (
          <button onClick={() => navigate(`/recap/${lastWeek.index}`)} className="w-full text-left rounded-xl bg-surface p-3.5">
            <p className="cap">Week {lastWeek.index} recap</p>
            <p className="text-[15px] font-semibold">{lastWeek.done} of {lastWeek.planned} {u} done. See your week ›</p>
          </button>
        )}
      </main>

      {touring && plan.data && <Tour steps={TODAY_TOUR} onClose={() => { setTouring(false); setTourPending(false); }} />}
      <LogRunSheet open={logOpen} onClose={() => setLogOpen(false)} units={u} defaultDate={logDate} onLogged={(_r, date) => { void missed.reload(); void t.reload(); void runs.reload(); void plan.reload(); setSel(date); }} />
      <CheckInSheet run={d.checkin} open={checkOpen} onClose={() => setCheckOpen(false)} />
    </div>
  );
}

/** A logged run on Today: the numbers big, tap for the full summary. */
function RunCard({ run, u, label, title, bar, note }: { run: Run; u: string; label: string; title: string; bar?: string; note?: string }) {
  return (
    <button onClick={() => navigate(`/run/${run.id}`)} className="w-full text-left rounded-2xl bg-surface p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="cap !text-good flex items-center gap-1.5">
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
          {label}
        </p>
        <span className="text-[13px] font-bold text-accent-text">Summary ›</span>
      </div>
      <div className="flex items-center gap-3">
        {bar && <span className={`w-1 self-stretch rounded ${bar}`} />}
        <h3 className="display text-[24px] leading-none">{title}</h3>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div><p className="text-[11px] text-muted font-semibold">Distance</p><p className="display text-[26px] leading-tight">{run.distance}<span className="text-[13px]"> {u}</span></p></div>
        <div><p className="text-[11px] text-muted font-semibold">Time</p><p className="display text-[26px] leading-tight tabular">{run.duration}</p></div>
        <div><p className="text-[11px] text-muted font-semibold">{run.avg_hr ? "Avg HR" : "Pace"}</p><p className="display text-[26px] leading-tight tabular">{run.avg_hr ? Math.round(run.avg_hr) : run.pace ?? "–"}<span className="text-[13px]">{run.avg_hr ? " bpm" : run.pace ? `/${u}` : ""}</span></p></div>
      </div>
      {(run.rpe || note) && <p className="text-[13px] text-muted">{run.rpe ? `Effort ${run.rpe}/10${run.feel ? ` · ${FEEL_LABEL[run.feel]}` : ""}` : ""}{run.rpe && note ? " · " : ""}{note ?? ""}</p>}
    </button>
  );
}
