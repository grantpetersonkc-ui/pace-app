import { useEffect, useState } from "react";
import { api, type EaseResult } from "../api";
import { Button, Choice, Screen } from "../components/ui";
import { fmtDay } from "../format";
import { navigate } from "../router";

export function EaseOff() {
  const [mode, setMode] = useState<"sick" | "trip">("sick");
  const [days, setDays] = useState(3);
  const [preview, setPreview] = useState<EaseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lengths = mode === "sick" ? [3, 5, 7] : [3, 7, 14, 21];
  useEffect(() => { if (!lengths.includes(days)) setDays(lengths[0]); }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let alive = true;
    setError(null);
    api.easePreview(mode, days).then((r) => alive && setPreview(r), (e) => alive && setError((e as Error).message));
    return () => { alive = false; };
  }, [mode, days]);
  const apply = async () => {
    setBusy(true);
    try { await api.ease(mode, days); navigate("/plan", true); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <Screen back={{ label: "Back", to: "/" }} title="Ease off" tabs={false}>
      <div className="grid grid-cols-2 gap-2">
        <Choice on={mode === "sick"} onClick={() => setMode("sick")} title="Not feeling 100%" sub="Shorter, easy runs" />
        <Choice on={mode === "trip"} onClick={() => setMode("trip")} title="Vacation / travel" sub="No runs, then ramp back" />
      </div>
      <div className="space-y-2">
        <h2 className="cap">For how long?</h2>
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${lengths.length}, minmax(0, 1fr))` }}>
          {lengths.map((d) => (
            <button key={d} aria-pressed={d === days} onClick={() => setDays(d)}
              className={`h-11 rounded-[10px] border text-sm font-bold ${d === days ? "border-accent bg-accent-tint text-accent-text" : "border-line bg-surface"}`}>{d} days</button>
          ))}
        </div>
      </div>
      <section className="rounded-[14px] bg-surface p-4 space-y-3" aria-label="What changes">
        <h2 className="display text-[22px]">What changes</h2>
        {preview && preview.changes.length === 0 && <p className="text-sm text-muted">No planned workouts in that window.</p>}
        {preview?.changes.slice(0, 8).map((r) => (
          <div key={r.date + r.was} className="flex items-center gap-3">
            <span className="w-14 text-xs text-muted">{fmtDay(r.date, { weekday: "short", day: "numeric" })}</span>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-dim line-through truncate">{r.was}</p>
              <p className={`text-sm font-semibold ${r.now === "Off" ? "text-muted" : "text-easy-text"}`}>{r.now}</p>
            </div>
          </div>
        ))}
        {preview && preview.changes.length > 8 && <p className="text-xs text-muted">and {preview.changes.length - 8} more</p>}
        {preview?.back && <p className="text-sm text-ink/80 border-t border-line pt-3">{preview.back}</p>}
      </section>
      {error && <p className="text-sm text-bad-text">{error}</p>}
      <Button className="w-full" loading={busy} disabled={busy || !preview || preview.changes.length === 0} onClick={apply}>Update my plan</Button>
    </Screen>
  );
}
