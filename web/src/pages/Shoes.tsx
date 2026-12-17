import { useState } from "react";
import { api } from "../api";
import { Button, ErrorBox, Field, inputCls, Screen, Spinner } from "../components/ui";
import { useAsync } from "../useAsync";

const USES = [{ id: "easy", label: "Easy runs" }, { id: "quality", label: "Workouts" }, { id: "long", label: "Long runs" }];

export function Shoes() {
  const s = useAsync(api.shoes);
  const plan = useAsync(api.plan);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [limit, setLimit] = useState("450");
  const [start, setStart] = useState("0");
  const [uses, setUses] = useState<string[]>(["easy", "long"]);
  const [error, setError] = useState<string | null>(null);
  const u = plan.data?.units ?? "mi";
  const add = async () => {
    setError(null);
    try { await api.addShoe(name, Number(limit) || null, Number(start) || 0, uses); setAdding(false); setName(""); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <Screen back={{ label: "Back", to: "/settings" }} title="Shoes" cap={`Miles come from the runs you log`} tabs={false}>
      {s.loading && !s.data && <Spinner />}
      {s.error && <ErrorBox message={s.error} />}
      {s.data?.length === 0 && !adding && <p className="text-sm text-muted">Add your shoes and each run is counted on the pair you use for that kind of run.</p>}
      {s.data?.map((x) => (
        <section key={x.id} className={`rounded-[14px] p-4 space-y-2.5 ${x.status === "replace" && !x.retired ? "bg-thr-tint border border-thr/50" : "bg-surface"} ${x.retired ? "opacity-50" : ""}`}>
          <div className="flex justify-between items-baseline">
            <h2 className="text-base font-bold">{x.name}</h2>
            <span className={`text-xs font-bold ${x.status === "replace" ? "text-thr-text" : "text-muted"}`}>{x.retired ? "Retired" : x.status === "replace" ? "Replace soon" : "Good"}</span>
          </div>
          <div className="h-2.5 rounded-full bg-bg overflow-hidden"><div className={`grow-x h-full rounded-full ${x.status === "replace" ? "bg-thr" : "bg-accent"}`} style={{ width: `${Math.min(100, x.fraction * 100)}%` }} /></div>
          <div className="flex justify-between text-[13px] text-ink/80">
            <span><b className="display text-[18px] text-ink">{x.distance}</b> of {x.limit} {u}</span>
            <span>{x.default_for.map((d) => USES.find((uu) => uu.id === d)?.label ?? d).join(", ")}</span>
          </div>
          <button className="text-sm font-semibold text-accent-text min-h-9" onClick={() => void api.retireShoe(x.id)}>{x.retired ? "Bring back" : "Retire"}</button>
        </section>
      ))}
      {adding ? (
        <section className="rounded-[14px] bg-surface p-4 space-y-4">
          <Field label="Name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Daily trainer" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Replace after (${u})`}><input inputMode="numeric" className={inputCls} value={limit} onChange={(e) => setLimit(e.target.value)} /></Field>
            <Field label={`Already run (${u})`}><input inputMode="numeric" className={inputCls} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          </div>
          <Field group label="Use for">
            <div className="flex flex-wrap gap-2">
              {USES.map((x) => (
                <button key={x.id} aria-pressed={uses.includes(x.id)} onClick={() => setUses(uses.includes(x.id) ? uses.filter((y) => y !== x.id) : [...uses, x.id])}
                  className={`h-10 px-3.5 rounded-full border text-sm font-bold ${uses.includes(x.id) ? "border-accent bg-accent-tint text-accent-text" : "border-line"}`}>{x.label}</button>
              ))}
            </div>
          </Field>
          {error && <p className="text-sm text-bad-text">{error}</p>}
          <div className="grid grid-cols-2 gap-2"><Button kind="secondary" onClick={() => setAdding(false)}>Cancel</Button><Button disabled={!name.trim()} onClick={add}>Add</Button></div>
        </section>
      ) : <Button kind="secondary" className="w-full" onClick={() => setAdding(true)}>Add a pair</Button>}
    </Screen>
  );
}
