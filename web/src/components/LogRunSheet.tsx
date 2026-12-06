import { useEffect, useRef, useState } from "react";
import { api, type Feel, type LogResult, type Units, todayISO } from "../api";
import { readScreenshot } from "../ocr";
import { Button, Field, inputCls, Segmented, Sheet } from "./ui";

export const FEELS: { value: Feel; label: string }[] = [
  { value: "great", label: "Great" }, { value: "ok", label: "OK" }, { value: "rough", label: "Rough" }, { value: "pain", label: "Pain" },
];

export function RpePicker({ value, onChange }: { value: number | null; onChange: (n: number) => void }) {
  return (
    <div className="grid grid-cols-10 gap-1">
      {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
        <button key={n} type="button" onClick={() => onChange(n)} aria-label={`Effort ${n}`}
          className={`aspect-square rounded-lg text-sm tabular border ${value === n ? "bg-accent text-ink border-accent font-semibold" : "bg-panel-2 border-line text-slate-300"}`}>
          {n}
        </button>
      ))}
    </div>
  );
}

const DUR_RE = /^\d{1,2}(:\d{2}){1,2}$/;

export function LogRunSheet({ open, onClose, units, defaultDate, onLogged }: {
  open: boolean; onClose: () => void; units: Units; defaultDate?: string; onLogged?: (r: LogResult) => void;
}) {
  const [date, setDate] = useState(defaultDate ?? todayISO());
  const [distance, setDistance] = useState("");
  const [duration, setDuration] = useState("");
  const [hr, setHr] = useState("");
  const [rpe, setRpe] = useState<number | null>(null);
  const [feel, setFeel] = useState<Feel | null>(null);
  const [source, setSource] = useState<"manual" | "screenshot">("manual");
  const [ocr, setOcr] = useState<{ busy: boolean; progress: number; note: string | null }>({ busy: false, progress: 0, note: null });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setDate(defaultDate ?? todayISO()); setDistance(""); setDuration(""); setHr(""); setRpe(null); setFeel(null);
    setSource("manual"); setOcr({ busy: false, progress: 0, note: null }); setError(null);
  }, [open, defaultDate]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setOcr({ busy: true, progress: 0, note: null });
    setError(null);
    try {
      const text = await readScreenshot(file, (p) => setOcr((o) => ({ ...o, progress: p })));
      const f = await api.parseScreenshot(text, units);
      if (f.distance !== undefined) setDistance(String(f.distance));
      if (f.duration) setDuration(f.duration);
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

  const valid = Number(distance) > 0 && DUR_RE.test(duration.trim()) && !!date;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.logRun({
        date, distance: Number(distance), duration: duration.trim(), avg_hr: hr ? Number(hr) : null,
        rpe, feel, source,
      });
      onLogged?.(r);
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
        <Button kind="secondary" className="w-full" disabled={ocr.busy} onClick={() => fileRef.current?.click()}>
          {ocr.busy ? `Reading screenshot… ${Math.round(ocr.progress * 100)}%` : "Fill from a screenshot"}
        </Button>
        {ocr.note && <p className="text-xs text-slate-400 -mt-2">{ocr.note}</p>}

        <Field label="Date"><input type="date" max={todayISO()} className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Distance (${units})`}>
            <input inputMode="decimal" className={inputCls} placeholder="5.0" value={distance} onChange={(e) => setDistance(e.target.value)} />
          </Field>
          <Field label="Time">
            <input inputMode="numeric" className={inputCls} placeholder="h:mm:ss" value={duration} onChange={(e) => setDuration(e.target.value)} />
          </Field>
        </div>
        <Field label="Avg heart rate (optional)">
          <input inputMode="numeric" className={inputCls} placeholder="bpm" value={hr} onChange={(e) => setHr(e.target.value.replace(/\D/g, ""))} />
        </Field>
        <Field group label="Effort (1 easy – 10 all-out)" hint="Used to decide when your paces should change.">
          <RpePicker value={rpe} onChange={setRpe} />
        </Field>
        <Field group label="How did it feel?">
          <Segmented value={feel ?? ("" as Feel)} onChange={setFeel} options={FEELS} />
        </Field>
        {feel === "pain" && <p className="text-xs text-amber-300">Pain is logged and holds your paces back from increasing. If it persists, rest and get it checked.</p>}
        {error && <p className="text-sm text-rose-300">{error}</p>}
        <Button className="w-full" disabled={!valid || busy} onClick={save}>{busy ? "Saving…" : "Save run"}</Button>
      </div>
    </Sheet>
  );
}
