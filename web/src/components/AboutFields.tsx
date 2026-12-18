import { INJURY_OPTIONS, type Injury, type Units } from "../api";
import { Field, inputCls, Segmented } from "./ui";

export interface About { age: string; weight: string; injuries: Injury[]; injuredNow: boolean }

export const KG_PER_LB = 0.45359237;

/** Form values → what the engine stores (weight always in kg). Blank fields are sent as null. */
export function aboutBody(a: About, units: Units) {
  const w = parseFloat(a.weight);
  return {
    age: a.age.trim() ? parseInt(a.age, 10) : null,
    weight_kg: Number.isFinite(w) && w > 0 ? Math.round((units === "mi" ? w * KG_PER_LB : w) * 10) / 10 : null,
    injuries: a.injuries,
    injured_now: a.injuredNow,
  };
}

export function aboutFromProfile(p: { age?: number | null; weight_kg?: number | null; injuries?: Injury[]; injured_now?: boolean }, units: Units): About {
  const w = p.weight_kg ? (units === "mi" ? Math.round(p.weight_kg / KG_PER_LB) : p.weight_kg) : null;
  return { age: p.age ? String(p.age) : "", weight: w ? String(w) : "", injuries: p.injuries ?? [], injuredNow: !!p.injured_now };
}

/** An entered age outside 13–100 (blank is fine: it's optional). */
export const ageInvalid = (age: string) => !!age.trim() && !(Number(age) >= 13 && Number(age) <= 100);

/** Age, weight and injury history: all optional, all used to make the plan gentler where it matters. */
export function AboutFields({ value, onChange, units }: { value: About; onChange: (update: (prev: About) => About) => void; units: Units }) {
  // functional updates, so quick taps in a row each build on the latest value
  const set = (patch: Partial<About>) => onChange((prev) => ({ ...prev, ...patch }));
  const toggle = (i: Injury) => onChange((prev) => ({ ...prev, injuries: prev.injuries.includes(i) ? prev.injuries.filter((x) => x !== i) : [...prev.injuries, i] }));
  const wUnit = units === "mi" ? "lb" : "kg";
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Age" hint={ageInvalid(value.age) ? "Enter an age from 13 to 100" : undefined}>
          <input className={inputCls} inputMode="numeric" pattern="[0-9]*" enterKeyHint="done" placeholder="e.g. 34" value={value.age}
            onChange={(e) => set({ age: e.target.value.replace(/\D/g, "").slice(0, 3) })} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
        </Field>
        <Field label={`Weight (${wUnit})`}>
          <input className={inputCls} inputMode="decimal" enterKeyHint="done" placeholder={units === "mi" ? "e.g. 165" : "e.g. 75"} value={value.weight}
            onChange={(e) => set({ weight: e.target.value.replace(/[^\d.]/g, "").slice(0, 5) })} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
        </Field>
      </div>
      <Field group label="Past running injuries" hint="Pick any you've had. They shape how fast mileage builds and which workouts you get.">
        <div className="flex flex-wrap gap-2">
          {INJURY_OPTIONS.map((o) => {
            const on = value.injuries.includes(o.value);
            return (
              <button key={o.value} type="button" aria-pressed={on} onClick={() => toggle(o.value)}
                className={`min-h-10 px-3.5 rounded-full border text-[14px] font-semibold transition-colors ${on ? "bg-accent-tint border-accent text-accent-text" : "bg-surface border-line text-ink/80"}`}>
                {o.label}
              </button>
            );
          })}
        </div>
      </Field>
      <Field group label="Anything hurting right now?">
        <Segmented value={value.injuredNow ? "yes" : "no"} onChange={(v) => set({ injuredNow: v === "yes" })} label="Hurting right now"
          options={[{ value: "no", label: "No, I'm good" }, { value: "yes", label: "Yes, a bit" }]} />
        {value.injuredNow && (
          <p className="text-[13px] text-thr-text mt-2 leading-snug">Your first 2 weeks will be easy runs only, at a little under your usual mileage, before the plan builds. If it hurts to run, get it checked before you start.</p>
        )}
      </Field>
      <p className="text-xs text-muted">All optional, and kept on this phone only. Weight is only used to estimate calories burned.</p>
    </div>
  );
}
