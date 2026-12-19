import { parseTime, TimeWheel } from "./TimeWheel";
import { useEffect, useRef, useState } from "react";
import { api, type Feel, type LogResult, type Plan, type Units, type Workout, todayISO } from "../api";
import { addDays, CATEGORY_STYLE, fmtDay, paceVerdict, runPace } from "../format";
import { toast } from "../toast";
import { readScreenshot } from "../ocr";
import { Button, Field, inputCls, Segmented, Sheet } from "./ui";

export const FEELS: { value: Feel; label: string }[] = [
  { value: "great", label: "Great" }, { value: "ok", label: "Good" }, { value: "rough", label: "Rough" }, { value: "pain", label: "Pain" },
];

export function RpePicker({ value, onChange }: { value: number | null; onChange: (n: number) => void }) {
  return (
    <div className="grid grid-cols-5 gap-2">
      {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
        <button key={n} type="button" onClick={() => onChange(n)} aria-label={`Effort ${n}`}
          className={`h-12 rounded-[10px] display text-[20px] border ${value === n ? "bg-accent text-white border-accent" : "bg-surface border-line text-ink"}`}>
          {n}
        </button>
      ))}
    </div>
  );
}


export function LogRunSheet({ open, onClose, units, defaultDate, onLogged, prefillDuration }: {
  open: boolean; onClose: () => void; units: Units; defaultDate?: string; onLogged?: (r: LogResult, date: string) => void;
  /** a time the runner just recorded (e.g. from the workout player): used as-is instead of the planned time */
  prefillDuration?: string;
}) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const touched = useRef({ distance: false, duration: false });
  const [date, setDate] = useState(defaultDate ?? todayISO());
  const [distance, setDistance] = useState("");
  const [duration, setDuration] = useState("30:00");
  const [hr, setHr] = useState("");
  const [rpe, setRpe] = useState<number | null>(null);
  const [feel, setFeel] = useState<Feel | null>(null);
  const [source, setSource] = useState<"manual" | "screenshot">("manual");
  const [ocr, setOcr] = useState<{ busy: boolean; progress: number; note: string | null }>({ busy: false, progress: 0, note: null });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [ocrOk, setOcrOk] = useState(true);
  useEffect(() => {
    fetch(new URL("tesseract/lang/eng.traineddata.gz", document.baseURI), { method: "HEAD" })
      .then((r) => setOcrOk(r.ok)).catch(() => setOcrOk(false));
  }, []);

  useEffect(() => {
    if (!open) return;
    touched.current = { distance: false, duration: !!prefillDuration };
    api.plan().then(setPlan).catch(() => setPlan(null));
    setDate(defaultDate ?? todayISO()); setDistance(""); setDuration(prefillDuration ?? "30:00"); setHr(""); setRpe(null); setFeel(null);
    setSource("manual"); setOcr({ busy: false, progress: 0, note: null }); setError(null);
  }, [open, defaultDate, prefillDuration]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setOcr({ busy: true, progress: 0, note: null });
    setError(null);
    try {
      const text = await readScreenshot(file, (p) => setOcr((o) => ({ ...o, progress: p })));
      const f = await api.parseScreenshot(text, units);
      if (f.distance !== undefined) { touched.current.distance = true; setDistance(String(f.distance)); }
      if (f.duration) { touched.current.duration = true; setDuration(f.duration); }
      if (f.avg_hr !== undefined) setHr(String(Math.round(f.avg_hr)));
      if (f.date_found) setDate(f.date > todayISO() ? todayISO() : f.date);
      setSource("screenshot");
      const missing = ["distance", "duration"].filter((k) => !f.found.includes(k));
      setOcr({
        busy: false, progress: 1,
        note: missing.length
          ? `Couldn't read ${missing.join(" or ")}. Fill ${missing.length > 1 ? "them" : "it"} in below.`
          : `Read from screenshot${f.date_found ? "" : " (date not found, check it)"}. Check the numbers before saving.`,
      });
    } catch (e) {
      setOcr({ busy: false, progress: 0, note: `Couldn't read that image: ${(e as Error).message}` });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  // the planned workout this run will count as: same day first, else a day either side (as the engine matches)
  const match: Workout | null = (() => {
    const all = plan?.weeks.flatMap((w) => w.workouts) ?? [];
    const open = all.filter((w) => w.status === "planned" || w.status === "missed");
    return open.find((w) => w.date === date) ?? open.find((w) => w.date === addDays(date, -1)) ?? open.find((w) => w.date === addDays(date, 1)) ?? null;
  })();
  // the engine's rule: within 30 % of the planned distance, or on the day itself 40–200 % of it
  const km = Number(distance);
  const fits = !match || !(km > 0) || Math.abs(km - match.distance) / match.distance <= 0.3
    || (match.date === date && km >= 0.4 * match.distance && km <= 2 * match.distance);
  useEffect(() => {
    if (!open || !match) return;
    if (!touched.current.distance) setDistance(String(match.distance));
    if (!touched.current.duration && match.seconds) {
      const m = Math.round(match.seconds / 60);
      setDuration(m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:00` : `${m}:00`);
    }
  }, [open, match?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const valid = Number(distance) > 0 && parseTime(duration).some((x) => x > 0) && !!date;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      let before = 0;
      try { before = (await api.points()).total; } catch { /* ignore */ }
      const r = await api.logRun({
        date, distance: Number(distance), duration: duration.trim(), avg_hr: hr ? Number(hr) : null,
        rpe, feel, source,
      });
      onLogged?.(r, date);
      const w = r.matched;
      const verdict = w ? paceVerdict(w.category, w.main_pace, runPace(Number(distance), duration), units) : null;
      const extra = [r.decision?.reason, verdict].filter(Boolean) as string[];
      let gained = "";
      try {
        const after = await api.points();
        const n = after.total - before;
        gained = ` · +${n} pts`;
        if (n > 0) window.dispatchEvent(new CustomEvent("pace:points", { detail: n }));
      } catch { /* points are a bonus */ }
      toast({ text: (w ? `Logged · counts as ${w.title}` : "Run logged") + gained, warnings: extra, tone: verdict ? "warn" : "ok" });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Log a run">
      <div className="space-y-4">
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
        {ocrOk ? (
          <Button kind="secondary" className="w-full" disabled={ocr.busy} onClick={() => fileRef.current?.click()}>
            {ocr.busy ? `Reading… ${Math.round(ocr.progress * 100)}%` : "Fill from a screenshot"}
          </Button>
        ) : <p className="text-xs text-muted">Reading screenshots works in the installed app. Type the run in here.</p>}
        {ocr.note && <p className="text-xs text-muted -mt-2">{ocr.note}</p>}

        <Field label="Date"><input type="date" max={todayISO()} className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <div className={`-mt-2 rounded-xl px-3.5 py-2.5 text-sm flex items-center gap-2.5 ${match && fits ? "bg-accent-tint" : "bg-surface"}`}>
          {match && !fits ? <span className="text-muted">Too far from the planned {match.distance} {units} {match.title.toLowerCase()} to count for it, so it's logged as an extra run.</span>
          : match ? <>
            <span className={`w-1 self-stretch rounded ${CATEGORY_STYLE[match.category].bar}`} />
            <span className="flex-1">Counts as <b>{match.title}</b>{match.date !== date ? ` (${fmtDay(match.date, { weekday: "short" })})` : ""} · {match.distance} {units} planned{km > 0 && km < 0.8 * match.distance ? " · partly done" : ""}</span>
          </> : <span className="text-muted">Nothing planned around this day. It's logged as an extra run and still counts toward your fitness.</span>}
        </div>
        <Field label={`Distance (${units})`}>
          <input inputMode="decimal" className={inputCls} placeholder="5.0" value={distance} onChange={(e) => {
            touched.current.distance = true; setDistance(e.target.value);
            // keep the pre-filled time in step with the distance until it's set by hand
            const km2 = Number(e.target.value);
            if (!touched.current.duration && match?.seconds && match.distance && km2 > 0) {
              const m = Math.round((match.seconds * km2) / match.distance / 60);
              setDuration(m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:00` : `${m}:00`);
            }
          }} />
        </Field>
        <Field group label="Time"><TimeWheel label="Run time" rows={3} value={duration} onChange={(v) => { touched.current.duration = true; setDuration(v); }} /></Field>
        <Field label="Avg heart rate (optional)">
          <input inputMode="numeric" className={inputCls} placeholder="bpm" value={hr} onChange={(e) => setHr(e.target.value.replace(/\D/g, ""))} />
        </Field>
        <Field group label="Effort (1 easy – 10 all-out)" hint="Used to decide when your paces should change.">
          <RpePicker value={rpe} onChange={setRpe} />
        </Field>
        <Field group label="How did it feel?">
          <Segmented value={feel ?? ("" as Feel)} onChange={setFeel} options={FEELS} />
        </Field>
        {feel === "pain" && <p className="text-xs text-bad-text">Pain is logged and holds your paces back from increasing. If it persists, rest and get it checked.</p>}
        {error && <p className="text-sm text-bad-text">{error}</p>}
        <div className="sticky -bottom-5 -mx-5 px-5 pt-3 pb-5 bg-bg border-t border-line z-10">
          <Button className="w-full" loading={busy} disabled={!valid || busy} onClick={save}>Save run</Button>
        </div>
      </div>
    </Sheet>
  );
}
