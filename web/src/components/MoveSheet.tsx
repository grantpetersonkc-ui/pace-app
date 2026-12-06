import { useEffect, useState } from "react";
import { api, type Workout } from "../api";
import { addDays, CATEGORY_STYLE, DAYS_LONG, fmtDay } from "../format";
import { Button, Sheet } from "./ui";

/** Touch-friendly "Move" sheet: pick a day in the same week, see guardrail warnings, confirm. */
export function MoveSheet({ workout, weekStart, weekWorkouts, restDays, open, onClose, onMoved }: {
  workout: Workout; weekStart: string; weekWorkouts: Workout[]; restDays: number[];
  open: boolean; onClose: () => void; onMoved: () => void;
}) {
  const [target, setTarget] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (open) { setTarget(null); setWarnings([]); setError(null); } }, [open]);

  const pick = async (date: string) => {
    setTarget(date);
    setError(null);
    try {
      const r = await api.move(workout.id, date, true);
      setWarnings(r.warnings);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const confirm = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await api.move(workout.id, target, false);
      onMoved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={`Move ${workout.title}`}>
      <div className="space-y-2">
        {DAYS_LONG.map((name, i) => {
          const date = addDays(weekStart, i);
          const other = weekWorkouts.find((w) => w.date === date && w.id !== workout.id);
          const current = date === workout.date;
          const selected = date === target;
          return (
            <button key={date} disabled={current} onClick={() => pick(date)}
              className={`w-full flex items-center gap-3 rounded-xl border px-3 min-h-14 text-left ${selected ? "border-accent bg-accent/10" : "border-line bg-panel-2"} disabled:opacity-50`}>
              <div className="w-24">
                <div className="font-medium">{name}</div>
                <div className="text-xs text-slate-500">{fmtDay(date, { month: "short", day: "numeric" })}</div>
              </div>
              <div className="flex-1 text-sm text-slate-300">
                {current ? "Currently here" : other ? (
                  <span className="inline-flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${CATEGORY_STYLE[other.category].dot}`} />{other.title} (swaps)</span>
                ) : restDays.includes(i) ? "Rest day" : "Free"}
              </div>
            </button>
          );
        })}
      </div>
      {warnings.length > 0 && (
        <div className="mt-4 rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-sm text-amber-200 space-y-1">
          {warnings.map((w) => <p key={w}>⚠︎ {w}</p>)}
        </div>
      )}
      {error && <p className="mt-3 text-sm text-rose-300">{error}</p>}
      <Button className="w-full mt-4" disabled={!target || busy} onClick={confirm}>
        {warnings.length ? "Move anyway" : "Move"}
      </Button>
    </Sheet>
  );
}
