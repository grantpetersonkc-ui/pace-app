import { isRepeat, type StepOrRepeat, type StepView, type Units } from "../api";
import { ZONE_STYLE } from "../format";

const KIND_LABEL: Record<StepView["kind"], string> = {
  warmup: "Warm up", work: "Run", recovery: "Recover", cooldown: "Cool down",
};

function StepRow({ step, units }: { step: StepView; units: Units }) {
  const amount = step.distance !== undefined ? `${step.distance.toFixed(2).replace(/\.?0+$/, "")} ${units}` : step.duration;
  const label = step.kind === "work" && step.zone ? step.target : KIND_LABEL[step.kind];
  return (
    <div className="flex items-start gap-3 py-2">
      <div className="w-20 shrink-0 tabular font-medium">{amount}</div>
      <div className="flex-1 min-w-0">
        <div className="text-sm">
          {step.kind === "work" && !step.zone ? step.target : label}
        </div>
        {step.note && <div className="text-xs text-slate-500">{step.note}</div>}
      </div>
      <div className={`text-right text-sm tabular ${step.zone ? ZONE_STYLE[step.zone] : "text-slate-400"}`}>
        {step.pace ? `${step.pace.fast}–${step.pace.slow}` : ""}
        {step.pace && <div className="text-[11px] text-slate-500">/{units}</div>}
      </div>
    </div>
  );
}

export function Steps({ steps, units }: { steps: StepOrRepeat[]; units: Units }) {
  return (
    <div className="divide-y divide-line/60">
      {steps.map((s, i) =>
        isRepeat(s) ? (
          <div key={i} className="py-2">
            <div className="rounded-xl border border-line bg-panel-2/60 px-3">
              <div className="pt-2 text-xs uppercase tracking-wide text-accent font-semibold">Repeat {s.repeat}×</div>
              <div className="divide-y divide-line/60">
                {s.steps.map((c, j) => <StepRow key={j} step={c} units={units} />)}
              </div>
            </div>
          </div>
        ) : (
          <StepRow key={i} step={s} units={units} />
        ),
      )}
    </div>
  );
}
