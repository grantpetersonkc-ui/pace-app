import { useState } from "react";
import { api } from "../api";
import { LogRunSheet } from "../components/LogRunSheet";
import { Button, ErrorBox, Screen, Spinner } from "../components/ui";
import { CATEGORY_STYLE, fmtDay } from "../format";
import { navigate } from "../router";
import { useAsync } from "../useAsync";

const FILTERS = [{ id: "all", label: "All" }, { id: "quality", label: "Workouts" }, { id: "long", label: "Long" }, { id: "easy", label: "Easy" }];

export function Runs() {
  const h = useAsync(api.history);
  const plan = useAsync(api.plan);
  const [f, setF] = useState("all");
  const [logOpen, setLogOpen] = useState(false);
  const u = plan.data?.units ?? "mi";
  const match = (c: string) => f === "all" || c === f || (f === "easy" && c === "recovery");
  return (
    <Screen back={{ label: "Progress", to: "/progress" }} title="Run history" right={<Button kind="ghost" onClick={() => setLogOpen(true)}>+ Log</Button>}>
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((x) => (
          <button key={x.id} aria-pressed={f === x.id} onClick={() => setF(x.id)}
            className={`h-9 px-3.5 rounded-full border text-[13px] font-bold ${f === x.id ? "bg-accent border-accent text-black" : "bg-surface border-line"}`}>{x.label}</button>
        ))}
      </div>
      {h.loading && !h.data && <Spinner />}
      {h.error && <ErrorBox message={h.error} />}
      {h.data && h.data.length === 0 && (
        <div className="rounded-[14px] border-2 border-dashed border-line p-6 text-center space-y-3">
          <p className="display text-[26px]">No runs yet</p>
          <p className="text-sm text-muted">Log a run after you finish it, typed in or from a screenshot.</p>
          <Button className="w-full" onClick={() => setLogOpen(true)}>Log a run</Button>
        </div>
      )}
      {h.data?.map((g) => {
        const runs = g.runs.filter((r) => match(r.category));
        if (!runs.length) return null;
        return (
          <section key={g.start} className="space-y-1.5">
            <p className="cap flex justify-between pt-2"><span>{g.index ? `Week ${g.index} · ` : ""}{fmtDay(g.start, { month: "short", day: "numeric" })}</span>
              <span className="text-ink">{g.distance}{g.planned ? ` of ${g.planned}` : ""} {u}</span></p>
            {runs.map((r) => (
              <button key={r.id} onClick={() => navigate(`/run/${r.id}`)} className="w-full flex items-center gap-3 rounded-xl bg-surface px-3 py-2.5 text-left">
                <span className={`w-1 self-stretch rounded ${CATEGORY_STYLE[r.category].bar}`} />
                <span className="w-10 text-xs text-muted leading-tight">{fmtDay(r.date, { weekday: "short" })}<br /><b className="text-ink text-[15px]">{Number(r.date.slice(8))}</b></span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-bold truncate">{r.title}</span>
                  <span className="block text-[13px] text-muted truncate">{r.duration}{r.pace ? ` · ${r.pace}/${u}` : ""}{r.hit ? " · on target" : ""}{r.shoe ? ` · ${r.shoe}` : ""}</span>
                </span>
                <span className="display text-[22px]">{r.distance}</span>
              </button>
            ))}
          </section>
        );
      })}
      <LogRunSheet open={logOpen} onClose={() => setLogOpen(false)} units={u} />
    </Screen>
  );
}
