import { isRepeat, type StepOrRepeat, type StepView, type Units } from "../api";
import { speedFromPace, ZONE_STYLE } from "../format";

const KIND_LABEL: Record<StepView["kind"], string> = { warmup: "Warm up", work: "Run", recovery: "Recover", cooldown: "Cool down" };

function amount(step: StepView, units: Units) {
  return step.distance !== undefined ? `${step.distance.toFixed(2).replace(/\.?0+$/, "")} ${units}` : step.duration;
}

function StepRow({ step, units, treadmill }: { step: StepView; units: Units; treadmill: boolean }) {
  const hard = step.kind === "work" && step.zone && step.zone !== "E";
  const label = step.kind === "work" ? (step.zone ? step.target : step.target) : KIND_LABEL[step.kind];
  const pace = step.pace ? (treadmill ? `${speedFromPace(step.pace.slow, units).split(" ")[0]}–${speedFromPace(step.pace.fast, units)}` : `${step.pace.fast}–${step.pace.slow}`) : "";
  return (
    <div className="flex items-center gap-3 py-2.5">
      <span className={`w-1 self-stretch rounded ${hard ? "bg-thr" : step.effort === "hill" ? "bg-bad" : "bg-easy"}`} />
      <div className="flex-1 min-w-0">
        <div className="text-[15px] font-semibold">{label}</div>
        <div className="text-xs text-muted">{amount(step, units)}{step.note ? ` · ${step.note}` : ""}</div>
      </div>
      <div className={`text-right text-sm font-semibold tabular ${step.zone ? ZONE_STYLE[step.zone] : "text-muted"}`}>
        {pace || (step.effort ? "By effort" : "")}
      </div>
    </div>
  );
}

export function Steps({ steps, units, treadmill = false }: { steps: StepOrRepeat[]; units: Units; treadmill?: boolean }) {
  return (
    <div className="space-y-2">
      {steps.map((s, i) =>
        isRepeat(s) ? (
          <div key={i} className="rounded-xl bg-thr-tint border border-thr/40 px-4 py-2">
            <div className="pt-1 cap !text-thr-text">Repeat {s.repeat} times</div>
            {s.steps.map((c, j) => <StepRow key={j} step={c} units={units} treadmill={treadmill} />)}
          </div>
        ) : (
          <div key={i} className="rounded-xl bg-surface px-4"><StepRow step={s} units={units} treadmill={treadmill} /></div>
        ),
      )}
    </div>
  );
}
