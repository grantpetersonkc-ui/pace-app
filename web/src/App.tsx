import { useCallback, useEffect, useState } from "react";
import { api, type Status } from "./api";
import { Card, Spinner } from "./components/ui";
import { TabBar } from "./components/TabBar";
import { Home } from "./pages/Home";
import { Onboarding } from "./pages/Onboarding";
import { Plan } from "./pages/Plan";
import { Runs } from "./pages/Runs";
import { Settings } from "./pages/Settings";
import { WorkoutDetail } from "./pages/WorkoutDetail";
import { navigate, usePath } from "./router";
import { requestPersistence } from "./storage";

export default function App() {
  const path = usePath();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      await api.refresh();
      setStatus(await api.status());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void refresh();
    void requestPersistence();
    const on = () => void api.status().then(setStatus);
    window.addEventListener("pace:changed", on);
    // new day while the app sat in the background: re-mark missed workouts
    const vis = () => document.visibilityState === "visible" && void api.refresh();
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("pace:changed", on);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [refresh]);

  if (error) return <div className="p-4 pt-safe"><Card className="border-rose-500/40"><p className="text-rose-300 text-sm">{error}</p></Card></div>;
  if (!status) return <Loading />;
  if (!status.onboarded || !status.has_plan) return <Onboarding onDone={() => navigate("/", true)} />;

  const workoutMatch = path.match(/^\/workout\/(\d+)$/);
  let page;
  if (workoutMatch) page = <WorkoutDetail id={Number(workoutMatch[1])} />;
  else if (path.startsWith("/plan")) page = <Plan />;
  else if (path.startsWith("/runs")) page = <Runs />;
  else if (path.startsWith("/settings")) page = <Settings />;
  else page = <Home />;

  return (
    <>
      {page}
      <TabBar path={path} />
    </>
  );
}

function Loading() {
  return (
    <div className="min-h-dvh flex flex-col items-center justify-center gap-2">
      <Spinner />
      <p className="text-sm text-slate-500 -mt-12">Starting the training engine…</p>
    </div>
  );
}
