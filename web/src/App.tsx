import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Status } from "./api";
import { Runner } from "./components/Runner";
import { TabBar } from "./components/TabBar";
import { Toaster } from "./components/Toaster";
import { EaseOff } from "./pages/EaseOff";
import { EditGoal } from "./pages/EditGoal";
import { Home } from "./pages/Home";
import { Install } from "./pages/Install";
import { Levels } from "./pages/Levels";
import { LevelUp } from "./components/LevelUp";
import { Load } from "./pages/Load";
import { Missed } from "./pages/Missed";
import { Onboarding } from "./pages/Onboarding";
import { Plan } from "./pages/Plan";
import { PlanAll } from "./pages/PlanAll";
import { Progress } from "./pages/Progress";
import { RacePlan, RaceResult } from "./pages/Race";
import { Recap } from "./pages/Recap";
import { RunSummary } from "./pages/RunSummary";
import { Runs } from "./pages/Runs";
import { Settings } from "./pages/Settings";
import { Shoes } from "./pages/Shoes";
import { Swap } from "./pages/Swap";
import { WorkoutDetail } from "./pages/WorkoutDetail";
import { applyAutoTheme, setTourPending } from "./prefs";
import { navDirection, navigate, usePath } from "./router";
import { requestPersistence } from "./storage";

const TAB_ROOTS = ["/", "/plan", "/progress", "/settings"];
const NO_TABS = /^\/(workout|swap|run|recap|load|race|goal|shoes|install|ease|missed|levels)\b/;

export default function App() {
  const path = usePath();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  // onboarding stays mounted until its "See my plan" button, even after the engine reports a plan
  const [onboarding, setOnboarding] = useState(false);
  // page transition: tab to tab cross-fades; going deeper slides in from the right, back from the left
  const prevPath = useRef(path);
  const anim = useRef("pg-fade");
  if (prevPath.current !== path) {
    const tab = (x: string) => TAB_ROOTS.includes(x);
    anim.current = tab(prevPath.current) && tab(path) ? "pg-fade" : navDirection() === "back" ? "pg-back" : "pg-fwd";
    prevPath.current = path;
  }

  const refresh = useCallback(async () => {
    try {
      await api.refresh();
      const s = await api.status();
      setStatus(s);
      if (!s.onboarded || !s.has_plan) setOnboarding(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    applyAutoTheme();
    void refresh();
    void requestPersistence();
    const on = () => void api.status().then((s) => { setStatus(s); if (!s.onboarded || !s.has_plan) setOnboarding(true); });
    window.addEventListener("pace:changed", on);
    const vis = () => document.visibilityState === "visible" && void api.refresh();
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("pace:changed", on);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [refresh]);

  if (error) return (
    <div className="min-h-dvh p-6 pt-safe flex flex-col justify-center gap-3">
      <p className="display text-[28px]">Pace couldn't start</p>
      <p className="text-sm text-bad-text">{error}</p>
      <button className="h-12 rounded-xl bg-accent text-black font-bold" onClick={() => location.reload()}>Try again</button>
    </div>
  );
  if (!status) return <Loading />;
  if (onboarding || !status.onboarded || !status.has_plan)
    return <Onboarding onDone={(tour) => { if (tour) setTourPending(true); setOnboarding(false); navigate("/", true); }} />;

  const m = (re: RegExp) => path.match(re);
  let page;
  let r: RegExpMatchArray | null;
  if ((r = m(/^\/workout\/(\d+)$/))) page = <WorkoutDetail id={Number(r[1])} />;
  else if ((r = m(/^\/swap\/(\d+)$/))) page = <Swap id={Number(r[1])} />;
  else if ((r = m(/^\/run\/(\d+)$/))) page = <RunSummary id={Number(r[1])} />;
  else if ((r = m(/^\/recap(?:\/(\d+))?$/))) page = <Recap week={r[1] ? Number(r[1]) : null} />;
  else if (path === "/plan/all") page = <PlanAll />;
  else if (path.startsWith("/plan")) page = <Plan />;
  else if (path === "/progress") page = <Progress />;
  else if (path.startsWith("/runs")) page = <Runs />;
  else if (path === "/load") page = <Load />;
  else if (path === "/race") page = <RacePlan />;
  else if (path === "/race/result") page = <RaceResult />;
  else if (path === "/goal") page = <EditGoal />;
  else if (path === "/shoes") page = <Shoes />;
  else if (path === "/install") page = <Install />;
  else if (path === "/levels") page = <Levels />;
  else if (path === "/ease") page = <EaseOff />;
  else if (path === "/missed") page = <Missed />;
  else if (path.startsWith("/settings")) page = <Settings />;
  else page = <Home />;

  return (
    <>
      <div key={path} className={anim.current}>{page}</div>
      {!NO_TABS.test(path) && <TabBar path={path} />}
      <Toaster raised={!NO_TABS.test(path)} />
      <LevelUp />
    </>
  );
}

function Loading() {
  return (
    <div className="min-h-dvh flex flex-col items-center justify-center gap-4 text-muted">
      <Runner size={90} />
      <p className="text-sm">Starting the training engine…</p>
    </div>
  );
}
