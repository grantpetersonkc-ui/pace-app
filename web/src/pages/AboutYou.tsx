import { useEffect, useState } from "react";
import { api } from "../api";
import { AboutFields, aboutBody, aboutFromProfile, ageInvalid, type About } from "../components/AboutFields";
import { Button, ErrorBox, Screen, Spinner } from "../components/ui";
import { toast } from "../toast";
import { useAsync } from "../useAsync";
import { navigate } from "../router";

/** Settings → About you: age, weight and injury history. Changing them rebuilds the plan around them. */
export function AboutYou() {
  const profile = useAsync(api.profile);
  const [about, setAbout] = useState<About | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (profile.data && !about) setAbout(aboutFromProfile(profile.data, profile.data.units)); }, [profile.data, about]);
  const back = { label: "Settings", to: "/settings" };
  if (profile.error && !profile.data) return <Screen title="About you" back={back} tabs={false}><ErrorBox message={profile.error} onRetry={profile.reload} /></Screen>;
  if (!profile.data || !about) return <Screen title="About you" back={back} tabs={false}><Spinner /></Screen>;
  const p = profile.data;
  const before = JSON.stringify(aboutBody(aboutFromProfile(p, p.units), p.units));
  const changed = JSON.stringify(aboutBody(about, p.units)) !== before;
  // weight only feeds calorie estimates; anything else reshapes the plan
  const planChanges = JSON.stringify({ ...aboutBody(about, p.units), weight_kg: null }) !== JSON.stringify({ ...JSON.parse(before), weight_kg: null });
  const save = async () => {
    setBusy(true); setError(null);
    try {
      await api.regenerate(aboutBody(about, p.units));
      toast({ text: planChanges ? "Plan rebuilt around you" : "Saved" });
      navigate("/settings", true);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <Screen title="About you" back={back} tabs={false}>
      <AboutFields value={about} onChange={(f) => setAbout((prev) => (prev ? f(prev) : prev))} units={p.units} />
      {planChanges && <p className="text-[13px] text-muted">Saving rebuilds your plan from next week with these in mind. Your logged runs stay as they are.</p>}
      {error && <p className="text-sm text-bad-text">{error}</p>}
      <Button className="w-full" kind={changed ? "primary" : "secondary"} loading={busy} disabled={!changed || ageInvalid(about.age)} onClick={save}>
        {!changed ? "No changes yet" : planChanges ? "Update my plan" : "Save"}
      </Button>
    </Screen>
  );
}
