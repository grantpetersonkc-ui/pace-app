import { isRepeat, type StepOrRepeat, type StepView } from "../api";

type Seg = { s: number; hard: boolean; kind: StepView["kind"] };

function segs(steps: StepOrRepeat[]): Seg[] {
  const out: Seg[] = [];
  const add = (st: StepView) => {
    const sec = st.duration_s ?? (st.distance_m ? st.distance_m / 3.2 : 60);
    const hard = st.kind === "work" && ((st.zone && st.zone !== "E") || st.effort === "hill" || st.effort === "all-out");
    out.push({ s: sec, hard: !!hard, kind: st.kind });
  };
  for (const s of steps) {
    if (isRepeat(s)) for (let i = 0; i < s.repeat; i++) s.steps.forEach(add);
    else add(s);
  }
  return out;
}

/** The workout as bars over time: tall = hard, short = easy. `onAccent` draws black bars on the orange card. */
export function Shape({ steps, minutes, onAccent = false, label }: { steps: StepOrRepeat[]; minutes: number; onAccent?: boolean; label: string }) {
  const ss = segs(steps);
  const hardCls = onAccent ? "bg-black" : "bg-thr";
  const easyCls = onAccent ? "bg-black/30" : "bg-easy";
  const ticks = [0, Math.round(minutes / 4), Math.round(minutes / 2), Math.round((minutes * 3) / 4), minutes];
  const anyHard = ss.some((x) => x.hard);
  return (
    <figure className="m-0" role="img" aria-label={label}>
      <div className="flex items-end gap-[3px] h-10 shape-draw" aria-hidden="true">
        {ss.map((x, i) => (
          <div key={i} style={{ flexGrow: x.s, flexBasis: 0, height: x.hard ? "100%" : anyHard ? "36%" : "60%" }}
            className={`rounded-[3px] min-w-[3px] ${x.hard ? hardCls : easyCls}`} />
        ))}
      </div>
      <div className={`flex justify-between text-[11px] mt-1.5 font-semibold ${onAccent ? "text-black/80" : "text-dim"}`} aria-hidden="true">
        {ticks.map((t, i) => <span key={i}>{t}{i === ticks.length - 1 ? " min" : ""}</span>)}
      </div>
    </figure>
  );
}
