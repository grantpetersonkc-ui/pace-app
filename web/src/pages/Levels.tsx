import { api } from "../api";
import { LevelBadge } from "../components/LevelBadge";
import { ErrorBox, Screen, Spinner } from "../components/ui";
import { fmtDay } from "../format";
import { navigate } from "../router";
import { useAsync } from "../useAsync";

const RULES: [string, string][] = [
  ["per_mile", "Every mile you run"], ["completed", "Finishing a planned run"], ["on_target", "Hitting a workout's target"],
  ["long", "Finishing a long run"], ["checkin", "Checking in after a run"], ["perfect_week", "A perfect week (every planned run done)"],
  ["race", "Entering a race result"],
];

export function Levels() {
  const pv = useAsync(api.points);
  const back = { label: "Back", to: "/" };
  if (pv.loading && !pv.data) return <Screen back={back}><Spinner /></Screen>;
  if (pv.error) return <Screen back={back} title="Levels"><ErrorBox message={pv.error} /></Screen>;
  const p = pv.data!;
  const L = p.level;
  return (
    <Screen back={back} tabs={false}>
      <section className="flex flex-col items-center text-center pt-2">
        <div className="pop"><LevelBadge index={L.index} colour={L.colour} size={120} glow /></div>
        <p className="cap mt-4" style={{ color: L.colour }}>Level {L.index} of {p.levels.length}</p>
        <h1 className="display text-[44px] font-black leading-none mt-1">{L.name}</h1>
        <p className="display text-[26px] mt-2 tabular">{p.total.toLocaleString()} <span className="text-[15px] text-muted">points</span></p>
      </section>

      {L.next ? (
        <section className="rounded-[14px] bg-surface p-4 space-y-2">
          <div className="flex justify-between text-sm"><span className="text-muted">Next: <b className="text-ink">{L.next.name}</b></span><span className="tabular">{(L.next.at - p.total).toLocaleString()} to go</span></div>
          <div className="h-3 rounded-full bg-raised overflow-hidden"><div className="grow-x h-full rounded-full" style={{ width: `${L.progress * 100}%`, background: L.colour }} /></div>
        </section>
      ) : <p className="text-center text-sm text-muted">Top level. Legendary.</p>}

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl bg-surface px-3 py-2.5"><p className="text-[11px] text-muted font-semibold">This week</p><p className="display text-[24px]">+{p.this_week}</p></div>
        <div className="rounded-xl bg-surface px-3 py-2.5"><p className="text-[11px] text-muted font-semibold">Perfect weeks</p><p className="display text-[24px]">{p.streak}<span className="text-[13px] text-muted"> in a row</span></p></div>
        <div className="rounded-xl bg-surface px-3 py-2.5"><p className="text-[11px] text-muted font-semibold">Best streak</p><p className="display text-[24px]">{p.best_streak}</p></div>
      </div>

      <section className="space-y-2">
        <h2 className="display text-[22px]">All levels</h2>
        <ul className="rounded-[14px] bg-surface px-4">
          {p.levels.map((l) => {
            const got = p.total >= l.at;
            return (
              <li key={l.index} className={`flex items-center gap-3 min-h-[52px] border-b border-line last:border-0 ${got ? "" : "opacity-45"}`}>
                <LevelBadge index={l.index} colour={got ? l.colour : "#5a5a5a"} size={30} />
                <span className={`flex-1 font-semibold ${l.index === L.index ? "" : ""}`}>{l.name}{l.index === L.index && <span className="text-xs text-accent-text font-bold ml-2">YOU</span>}</span>
                <span className="text-sm text-muted tabular">{l.at.toLocaleString()} pts</span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="display text-[22px]">How to earn points</h2>
        <ul className="rounded-[14px] bg-surface px-4">
          {RULES.map(([k, label]) => (
            <li key={k} className="flex justify-between items-center min-h-11 border-b border-line last:border-0 text-[14px]">
              <span>{label}</span><b className="text-accent-text tabular">+{p.rules[k]}</b>
            </li>
          ))}
        </ul>
      </section>

      {p.history.length > 0 && (
        <section className="space-y-2 pb-2">
          <h2 className="display text-[22px]">Recent points</h2>
          <ul className="rounded-[14px] bg-surface px-4">
            {p.history.slice(0, 12).map((h, i) => (
              <li key={i}>
                <button disabled={!h.run_id} onClick={() => h.run_id && navigate(`/run/${h.run_id}`)} className="no-press w-full flex items-center gap-3 min-h-11 border-b border-line text-left text-[14px]">
                  <span className="w-14 text-muted text-xs">{fmtDay(h.date, { month: "short", day: "numeric" })}</span>
                  <span className="flex-1">{h.label}</span>
                  <b className="text-accent-text tabular">+{h.pts}</b>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Screen>
  );
}
