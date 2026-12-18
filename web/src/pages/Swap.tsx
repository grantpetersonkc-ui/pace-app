import { useEffect, useState } from "react";
import { api } from "../api";
import { Button, Choice, ErrorBox, Screen, Spinner } from "../components/ui";
import { navigate } from "../router";
import { useAsync } from "../useAsync";

export function Swap({ id }: { id: number }) {
  const w = useAsync(() => api.workout(id), [id]);
  const opts = useAsync(() => api.swapOptions(id), [id]);
  const plan = useAsync(api.plan);
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!pick && opts.data?.length) setPick(opts.data[0].id); }, [opts.data, pick]);
  const back = { label: "Workout", to: `/workout/${id}` };
  if ((w.loading || opts.loading) && !opts.data) return <Screen back={back}><Spinner /></Screen>;
  if (w.error || opts.error) return <Screen back={back}><ErrorBox message={(w.error || opts.error)!} /></Screen>;
  const u = plan.data?.units ?? "mi";
  const apply = async () => {
    if (!pick) return;
    setBusy(true);
    setError(null);
    try { await api.swap(id, pick); navigate(`/workout/${id}`, true); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <Screen back={back} cap={w.data?.title} title="Swap this workout" tabs={false}>
      <div className="space-y-2">
        {opts.data!.map((o) => (
          <Choice key={o.id} on={pick === o.id} onClick={() => setPick(o.id)} title={o.title} sub={o.sub}
            right={<span className="display text-[20px] whitespace-nowrap">{o.distance} {u}</span>} />
        ))}
      </div>
      <p className="text-sm text-muted">Swaps keep this week's mileage in check and never put two hard days back to back.</p>
      {error && <p className="text-sm text-bad-text">{error}</p>}
      <Button className="w-full" loading={busy} disabled={!pick || busy} onClick={apply}>Swap workout</Button>
    </Screen>
  );
}
