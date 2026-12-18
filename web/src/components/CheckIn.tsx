import { useState } from "react";
import { api, type Decision, type Feel, type Run } from "../api";
import { FEELS, RpePicker } from "./LogRunSheet";
import { Button, Field, Note, Sheet } from "./ui";

const RPE_WORD = ["", "Barely working", "Very easy", "Easy", "Comfortable", "Steady", "Moderate", "Comfortably hard", "Hard", "Very hard", "All-out"];

export function CheckInSheet({ run, open, onClose }: { run: Run | null; open: boolean; onClose: () => void }) {
  const [rpe, setRpe] = useState<number | null>(run?.rpe ?? null);
  const [feel, setFeel] = useState<Feel | null>(run?.feel ?? (run?.rpe ? "ok" : null));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Decision | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  if (!run) return null;
  const save = async () => {
    if (rpe == null || !feel) return;
    setBusy(true);
    setError(null);
    try { setResult((await api.checkin(run.id, rpe, feel)).decision); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const close = () => { setRpe(null); setFeel(null); setResult(undefined); onClose(); };
  return (
    <Sheet open={open} onClose={close} title="How did it feel?">
      {result !== undefined ? (
        <div className="space-y-4">
          <Note>{result ? result.reason : "Saved. Your paces stay as they are for now."}</Note>
          <Button className="w-full" onClick={close}>Done</Button>
        </div>
      ) : (
        <div className="space-y-5">
          <p className="text-sm text-muted">{run.workout_title ?? "Run"} · {run.distance} · {run.duration}</p>
          <Field group label="Effort (1 very easy – 10 all-out)">
            <RpePicker value={rpe} onChange={setRpe} />
            {rpe && <p className="text-sm text-ink/80 mt-2">{rpe} · {RPE_WORD[rpe]}</p>}
          </Field>
          <Field group label="How does your body feel?">
            <div className="grid grid-cols-2 gap-2">
              {FEELS.map((f) => (
                <button key={f.value} type="button" aria-pressed={feel === f.value} onClick={() => setFeel(f.value)}
                  className={`h-12 rounded-[10px] border font-semibold ${feel === f.value ? (f.value === "pain" ? "border-bad bg-bad-tint text-bad-text" : "border-accent bg-accent-tint text-accent-text") : "border-line bg-surface"}`}>
                  {f.label}
                </button>
              ))}
            </div>
          </Field>
          {feel === "pain" && <Note tone="bad">Pain is noted and keeps your paces from going up. If it's still there tomorrow, use Not feeling 100% on today's workout.</Note>}
          {error && <p className="text-sm text-bad-text">{error}</p>}
          <Button className="w-full" loading={busy} disabled={rpe == null || !feel || busy} onClick={save}>Save check-in</Button>
        </div>
      )}
    </Sheet>
  );
}
