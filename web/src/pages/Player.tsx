import { useEffect, useMemo, useRef, useState } from "react";
import { api, isRepeat, type StepView, type Units, type Workout } from "../api";
import { formatTime } from "../components/TimeWheel";
import { LogRunSheet } from "../components/LogRunSheet";
import { ErrorBox, Screen, Spinner } from "../components/ui";
import { paceSecs } from "../format";
import { navigate } from "../router";
import { useAsync } from "../useAsync";

/** One timed piece of the workout, with repeats expanded. */
interface Seg {
  kind: StepView["kind"];
  title: string;       // "Interval 2 of 5"
  target: string;      // "8:23–8:40 /mi" or "Fast but relaxed"
  secs: number;
  estimated: boolean;  // a distance step timed from its target pace
  detail: string;      // "800 m" / "3:00"
  speech: string;
}

const KIND_TITLE: Record<StepView["kind"], string> = { warmup: "Warm up", work: "Run", recovery: "Recover", cooldown: "Cool down" };
const KIND_COLOR: Record<StepView["kind"], string> = { warmup: "#2f8cff", work: "#FF5A1F", recovery: "#3a3a3a", cooldown: "#2f8cff" };
const UNIT_M: Record<Units, number> = { mi: 1609.344, km: 1000 };

const sayPace = (p: string) => p.replace(":", " ");
const sayDuration = (s: number) => {
  const m = Math.floor(s / 60), r = Math.round(s % 60);
  if (m && r) return `${m} minute${m === 1 ? "" : "s"} ${r} seconds`;
  return m ? `${m} minute${m === 1 ? "" : "s"}` : `${r} seconds`;
};
const clock = (s: number) => {
  const t = Math.max(0, Math.ceil(s));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), r = t % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
};

/** Steps → timed segments. Distance steps are timed from the middle of their pace range (or a gentle 10:00/mi). */
export function segments(w: Workout, units: Units): Seg[] {
  const out: Seg[] = [];
  const flat: { s: StepView; rep?: [number, number] }[] = [];
  for (const s of w.steps ?? []) {
    if (isRepeat(s)) for (let i = 1; i <= s.repeat; i++) for (const c of s.steps) flat.push({ s: c, rep: c.kind === "work" ? [i, s.repeat] : undefined });
    else flat.push({ s });
  }
  for (const { s, rep } of flat) {
    const pace = s.pace ? `${s.pace.fast}–${s.pace.slow}` : null;
    const mid = s.pace ? ((paceSecs(s.pace.fast) ?? 0) + (paceSecs(s.pace.slow) ?? 0)) / 2 : 0;
    const perUnit = mid || (units === "mi" ? 600 : 373);
    const estimated = s.duration_s == null;
    const secs = s.duration_s ?? Math.round(((s.distance_m ?? 0) / UNIT_M[units]) * perUnit);
    const title = rep ? `Interval ${rep[0]} of ${rep[1]}` : s.kind === "work" ? s.target : KIND_TITLE[s.kind];
    const detail = estimated ? `${s.distance} ${units}` : (s.duration ?? clock(secs));
    const target = pace ? `${pace} /${units}` : s.target;
    const what = estimated ? `${s.distance} ${units === "mi" ? (s.distance === 1 ? "mile" : "miles") : "kilometres"}` : sayDuration(secs);
    const how = pace ? `at ${sayPace(s.pace!.fast)} to ${sayPace(s.pace!.slow)} per ${units === "mi" ? "mile" : "kilometre"}` : s.target.toLowerCase();
    out.push({ kind: s.kind, title, target, secs: Math.max(5, secs), estimated, detail, speech: `${title}. ${what}, ${how}.` });
  }
  return out;
}

/** Voice + beeps. iPhone only allows sound after a tap, so unlock() runs inside the Start tap. */
function useSound(muted: boolean) {
  const ctx = useRef<AudioContext | null>(null);
  const unlock = () => {
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx.current ??= new AC();
      void ctx.current.resume();
      window.speechSynthesis?.speak(new SpeechSynthesisUtterance(""));
    } catch { /* no audio: the screen still works */ }
  };
  const beep = (long = false) => {
    if (muted || !ctx.current) return;
    const c = ctx.current, o = c.createOscillator(), g = c.createGain();
    o.frequency.value = long ? 880 : 660;
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.35, c.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + (long ? 0.6 : 0.18));
    o.connect(g).connect(c.destination);
    o.start(); o.stop(c.currentTime + (long ? 0.65 : 0.2));
  };
  const say = (text: string) => {
    if (muted || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.03;
    window.speechSynthesis.speak(u);
  };
  return { unlock, beep, say };
}

/** Keep the screen on while the workout runs (where the phone allows it). */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const get = () => navigator.wakeLock.request("screen").then((l) => { lock = l; }).catch(() => {});
    void get();
    const vis = () => { if (document.visibilityState === "visible") void get(); };
    document.addEventListener("visibilitychange", vis);
    return () => { document.removeEventListener("visibilitychange", vis); void lock?.release(); };
  }, [on]);
}

type Phase = "ready" | "running" | "paused" | "done";

export function Player({ id }: { id: number }) {
  const w = useAsync(() => api.workout(id), [id]);
  const plan = useAsync(api.plan);
  const units: Units = plan.data?.units ?? "mi";
  const segs = useMemo(() => (w.data ? segments(w.data, units) : []), [w.data, units]);
  const total = segs.reduce((a, s) => a + s.secs, 0);
  const starts = useMemo(() => segs.reduce<number[]>((a, _s, i) => [...a, i ? a[i - 1] + segs[i - 1].secs : 0], []), [segs]);

  const [phase, setPhase] = useState<Phase>("ready");
  const [muted, setMuted] = useState(() => { try { return localStorage.getItem("pace-player-muted") === "1"; } catch { return false; } });
  const [, tick] = useState(0);
  const [logOpen, setLogOpen] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  // elapsed = banked + (now - since) while running; based on the clock so a locked phone catches up when it wakes
  const banked = useRef(0);
  const since = useRef(0);
  const offset = useRef(0); // time skipped forward with "skip step"
  const spoken = useRef(new Set<string>());
  const sound = useSound(muted);
  useWakeLock(phase === "running" || phase === "paused");

  const elapsed = (phase === "running" ? banked.current + (Date.now() - since.current) / 1000 : banked.current) + offset.current;
  let idx = segs.findIndex((_, i) => elapsed < starts[i] + segs[i].secs);
  if (idx < 0) idx = segs.length - 1;
  const seg = segs[idx];
  const inSeg = seg ? elapsed - starts[idx] : 0;
  const left = seg ? seg.secs - inSeg : 0;

  useEffect(() => {
    if (phase !== "running") return;
    const t = window.setInterval(() => tick((n) => n + 1), 250);
    return () => window.clearInterval(t);
  }, [phase]);

  // cues: each said once per segment
  useEffect(() => {
    if (phase !== "running" || !seg) return;
    const once = (key: string, fn: () => void) => { if (!spoken.current.has(key)) { spoken.current.add(key); fn(); } };
    if (elapsed >= total) {
      once("done", () => { sound.beep(true); sound.say("Workout complete. Nice work."); });
      banked.current = total - offset.current; setPhase("done");
      return;
    }
    once(`start-${idx}`, () => {
      if (idx > 0) sound.beep(true);
      sound.say(seg.speech);
    });
    if (seg.secs >= 120 && inSeg >= seg.secs / 2) once(`half-${idx}`, () => sound.say("Halfway."));
    if (seg.kind === "work" && seg.secs >= 40 && left <= 10.5 && left > 9) once(`ten-${idx}`, () => sound.say("10 seconds."));
    if (seg.secs >= 600) {
      const mark = Math.floor(inSeg / 300);
      if (mark >= 1 && inSeg < seg.secs - 60) once(`mark-${idx}-${mark}`, () => sound.say(`${Math.round(left / 60)} minutes to go in this part.`));
    }
    for (const n of [3, 2, 1]) if (left <= n && left > n - 1 && idx < segs.length) once(`b${n}-${idx}`, () => sound.beep());
  });

  const start = () => {
    sound.unlock();
    spoken.current.clear();
    banked.current = 0; offset.current = 0; since.current = Date.now();
    setPhase("running");
  };
  const pause = () => { banked.current += (Date.now() - since.current) / 1000; setPhase("paused"); sound.say("Paused."); };
  const resume = () => { since.current = Date.now(); setPhase("running"); sound.say("Resuming."); };
  const skipStep = () => { if (seg) offset.current += left + 0.05; tick((n) => n + 1); };
  const finish = () => { if (phase === "running") banked.current += (Date.now() - since.current) / 1000; setPhase("done"); setConfirmEnd(false); };
  const toggleMute = () => { const m = !muted; setMuted(m); try { localStorage.setItem("pace-player-muted", m ? "1" : "0"); } catch { /* private mode */ } if (m) window.speechSynthesis?.cancel(); };

  const back = { label: "Workout", to: `/workout/${id}` };
  if (w.error && !w.data) return <Screen back={back} tabs={false}><ErrorBox message={w.error} onRetry={w.reload} /></Screen>;
  if (!w.data || !plan.data) return <Screen back={back} tabs={false}><Spinner /></Screen>;
  const x = w.data;
  if (!segs.length) return <Screen back={back} tabs={false} title={x.title}><p className="text-muted">This workout has no timed steps to play.</p></Screen>;

  // actual running time (what the runner did), not including skipped-forward time
  const ran = Math.max(0, banked.current);
  const ranText = (() => { const t = Math.round(ran); return formatTime(Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60); })();
  const next = segs[idx + 1];

  return (
    <div className="fixed inset-0 z-40 bg-black text-white flex flex-col pt-safe pb-safe pl-safe pr-safe">
      <div className="flex items-center justify-between px-4 h-12">
        <button onClick={() => (phase === "running" || phase === "paused" ? setConfirmEnd(true) : navigate(`/workout/${id}`, true))} className="min-h-11 px-2 text-[15px] text-white/70" aria-label="Close player">✕</button>
        <p className="text-[15px] font-semibold truncate px-2">{x.title}</p>
        <button onClick={toggleMute} className="min-h-11 px-2 text-[14px] text-white/70" aria-pressed={muted}>{muted ? "Sound off" : "Sound on"}</button>
      </div>

      {/* whole-workout strip, coloured by part */}
      <div className="px-5 flex gap-[2px] h-2" aria-hidden="true">
        {segs.map((s, i) => {
          const f = i < idx ? 1 : i > idx ? 0 : Math.min(1, inSeg / s.secs);
          return (
            <div key={i} className="h-full rounded-full overflow-hidden bg-white/12" style={{ flex: s.secs }}>
              <div className="h-full" style={{ width: `${(phase === "ready" ? 0 : phase === "done" ? 1 : f) * 100}%`, background: KIND_COLOR[s.kind] === "#3a3a3a" ? "#8a8a8a" : KIND_COLOR[s.kind] }} />
            </div>
          );
        })}
      </div>

      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center" aria-live="polite">
        {phase === "ready" && (
          <>
            <p className="cap !text-white/60">{segs.length} parts · about {clock(total)}</p>
            <h1 className="display text-[44px] font-black mt-2 leading-none">{x.title}</h1>
            <p className="text-white/70 mt-3 text-[15px] max-w-xs">The app talks you through each part. Keep the screen on, and turn your volume up.</p>
            <ol className="mt-6 w-full max-w-xs text-left text-[14px] space-y-1.5 max-h-[34vh] overflow-y-auto">
              {segs.map((s, i) => (
                <li key={i} className="flex gap-2.5 items-baseline">
                  <span className="h-2 w-2 rounded-full shrink-0 translate-y-[-1px]" style={{ background: KIND_COLOR[s.kind] === "#3a3a3a" ? "#8a8a8a" : KIND_COLOR[s.kind] }} />
                  <span className="flex-1">{s.title} <span className="text-white/50">· {s.estimated ? "about " : ""}{s.detail}</span></span>
                  <span className="text-white/60 tabular">{s.target}</span>
                </li>
              ))}
            </ol>
          </>
        )}

        {(phase === "running" || phase === "paused") && seg && (
          <>
            <p className="cap" style={{ color: KIND_COLOR[seg.kind] === "#3a3a3a" ? "#bdbdbd" : KIND_COLOR[seg.kind] }}>{seg.title}</p>
            <p className="display font-black tabular leading-none mt-2" style={{ fontSize: "min(28vw, 132px)" }}>{clock(left)}</p>
            <p className="text-[13px] text-white/50 mt-1">{seg.estimated ? `about ${seg.detail} at this pace` : `${seg.detail} total`}</p>
            <p className="display text-[30px] mt-5">{seg.target}</p>
            {phase === "paused" && <p className="mt-4 rounded-full bg-white/15 px-3 py-1 text-[14px] font-semibold">Paused</p>}
            <div className="mt-8 w-full max-w-xs rounded-xl bg-white/8 px-4 py-3 text-left">
              {next
                ? <p className="text-[14px]"><span className="text-white/50">Next · </span>{next.title} <span className="text-white/50">· {next.estimated ? "about " : ""}{next.detail}</span></p>
                : <p className="text-[14px] text-white/70">Last part. Finish strong.</p>}
            </div>
          </>
        )}

        {phase === "done" && (
          <>
            <p className="cap !text-[#3ddc84]">Workout complete</p>
            <h1 className="display text-[46px] font-black mt-2 leading-none">Nice work.</h1>
            <p className="text-white/70 mt-3 text-[15px]">{ranText} of running. Log it to get your summary and points.</p>
          </>
        )}
      </div>

      <div className="px-5 pb-4 space-y-3">
        {phase === "running" || phase === "paused" ? (
          <>
            <div className="flex justify-between text-[13px] text-white/60 tabular">
              <span>{clock(elapsed)} elapsed</span><span>{clock(Math.max(0, total - elapsed))} to go</span>
            </div>
            <div className="grid grid-cols-[1fr_2fr_1fr] gap-2.5">
              <button onClick={() => setConfirmEnd(true)} className="min-h-14 rounded-2xl bg-white/12 text-[15px] font-semibold">End</button>
              <button onClick={phase === "running" ? pause : resume} className="min-h-14 rounded-2xl bg-[#FF5A1F] text-black display text-[24px]">{phase === "running" ? "Pause" : "Resume"}</button>
              <button onClick={skipStep} className="min-h-14 rounded-2xl bg-white/12 text-[15px] font-semibold" aria-label="Skip to the next part">Skip ›</button>
            </div>
          </>
        ) : phase === "ready" ? (
          <button onClick={start} className="w-full min-h-14 rounded-2xl bg-[#FF5A1F] text-black display text-[26px]">Start</button>
        ) : (
          <div className="space-y-2">
            <button onClick={() => setLogOpen(true)} className="w-full min-h-14 rounded-2xl bg-[#FF5A1F] text-black display text-[24px]">Log this run</button>
            <button onClick={() => navigate(`/workout/${id}`, true)} className="w-full min-h-11 text-[15px] font-semibold text-white/60">Not now</button>
          </div>
        )}
      </div>

      {confirmEnd && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-end" onClick={() => setConfirmEnd(false)}>
          <div className="w-full bg-[#1a1a1a] rounded-t-3xl p-5 pb-safe space-y-2.5" onClick={(e) => e.stopPropagation()}>
            <p className="display text-[24px]">End the workout?</p>
            <p className="text-[14px] text-white/60">You can still log what you ran.</p>
            <button onClick={finish} className="w-full min-h-13 rounded-2xl bg-[#FF5A1F] text-black display text-[22px] py-3">End and log it</button>
            <button onClick={() => { setConfirmEnd(false); navigate(`/workout/${id}`, true); }} className="w-full min-h-12 rounded-2xl bg-white/10 text-[15px] font-semibold">End without logging</button>
            <button onClick={() => setConfirmEnd(false)} className="w-full min-h-11 text-[15px] font-semibold text-white/60">Keep going</button>
          </div>
        </div>
      )}

      <LogRunSheet open={logOpen} onClose={() => setLogOpen(false)} units={units} defaultDate={x.date} prefillDuration={ran > 30 ? ranText : undefined}
        onLogged={() => navigate("/", true)} />
    </div>
  );
}
