import { useCallback, useEffect, useRef, useState } from "react";
import type React from "react";
import { api, type Status } from "./api";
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
import { back, isMorphing, navDirection, navigate, scrollToTop, usePath } from "./router";
import { requestPersistence } from "./storage";
import { Debug } from "./pages/Debug";
import { AboutYou } from "./pages/AboutYou";
import { Player } from "./pages/Player";
import { Account, ConflictSheet } from "./pages/Account";
import { PaceLoader } from "./components/PaceLoader";

const TAB_ROOTS = ["/", "/plan", "/progress", "/settings"];
const NO_TABS = /^\/(workout|swap|run|recap|load|race|goal|shoes|install|ease|missed|levels|debug|about|play|account)\b/;

export default function App() {
  const path = usePath();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  // onboarding stays mounted until its "See my plan" button, even after the engine reports a plan
  const [onboarding, setOnboarding] = useState(false);
  // page transition: tab to tab cross-fades; going deeper slides in from the right, back from the left
  const prevPath = useRef(path);
  const pageRef = useRef<HTMLDivElement>(null);
  const swiped = useRef(false);
  useEdgeSwipeBack(pageRef, !TAB_ROOTS.includes(path), () => { swiped.current = true; back("/"); });
  const anim = useRef("pg-fade");
  if (prevPath.current !== path) {
    const tab = (x: string) => TAB_ROOTS.includes(x);
    anim.current = isMorphing() || swiped.current ? "" : tab(prevPath.current) && tab(path) ? "pg-fade" : navDirection() === "back" ? "pg-back" : "pg-fwd";
    swiped.current = false;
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
    return <Onboarding onDone={(tour) => { if (tour) setTourPending(true); setOnboarding(false); navigate("/", true); scrollToTop(); }} />;

  const m = (re: RegExp) => path.match(re);
  let page;
  let r: RegExpMatchArray | null;
  if ((r = m(/^\/workout\/(\d+)$/))) page = <WorkoutDetail id={Number(r[1])} />;
  else if ((r = m(/^\/play\/(\d+)$/))) page = <Player id={Number(r[1])} />;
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
  else if (path === "/about") page = <AboutYou />;
  else if (path === "/account") page = <Account />;
  else if (path === "/shoes") page = <Shoes />;
  else if (path === "/install") page = <Install />;
  else if (path === "/levels") page = <Levels />;
  else if (path === "/debug") page = <Debug />;
  else if (path === "/ease") page = <EaseOff />;
  else if (path === "/missed") page = <Missed />;
  else if (path.startsWith("/settings")) page = <Settings />;
  else page = <Home />;

  return (
    <>
      <div key={path} ref={pageRef} className={`${anim.current} ${anim.current === "pg-fade" ? "no-stagger" : ""}`}>{page}</div>
      {!NO_TABS.test(path) && <TabBar path={path} />}
      <Toaster raised={!NO_TABS.test(path)} />
      <LevelUp />
      <ConflictSheet />
    </>
  );
}

function Loading() {
  return <PaceLoader />;
}

/** iOS-style swipe from the left edge to go back (the installed app has no browser gesture for it).
 *  The page follows the finger; let go past a third of the way, or flick, and it goes back. */
function useEdgeSwipeBack(ref: React.RefObject<HTMLDivElement | null>, enabled: boolean, onBack: () => void) {
  // keep the latest callback without re-attaching listeners (a re-render mid-swipe would drop the gesture)
  const cb = useRef(onBack);
  cb.current = onBack;
  useEffect(() => {
    if (!enabled) return;
    let x0 = 0, y0 = 0, t0 = 0, dx = 0, state: "idle" | "maybe" | "drag" = "idle";
    const el = () => ref.current;
    const start = (e: TouchEvent) => {
      const t = e.touches[0];
      if (e.touches.length !== 1 || t.clientX > 24) return;
      x0 = t.clientX; y0 = t.clientY; t0 = performance.now(); dx = 0; state = "maybe";
    };
    const move = (e: TouchEvent) => {
      if (state === "idle") return;
      const t = e.touches[0];
      dx = t.clientX - x0; const dy = t.clientY - y0;
      if (state === "maybe") {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { state = "idle"; return; }
        if (dx > 10) { state = "drag"; const p = el(); if (p) { p.style.transition = "none"; p.style.boxShadow = "-12px 0 30px rgba(0,0,0,.45)"; } }
        else return;
      }
      e.preventDefault();
      const p = el(); if (p) p.style.transform = `translateX(${Math.max(0, dx)}px)`;
    };
    const end = () => {
      if (state !== "drag") { state = "idle"; return; }
      state = "idle";
      const p = el(); if (!p) return;
      const v = dx / Math.max(1, performance.now() - t0);
      const go = dx > window.innerWidth * 0.33 || v > 0.6;
      p.style.transition = "transform .24s cubic-bezier(.2,.8,.2,1)";
      p.style.transform = go ? `translateX(${window.innerWidth}px)` : "translateX(0)";
      window.setTimeout(() => {
        if (go) cb.current();
        p.style.transition = ""; p.style.transform = ""; p.style.boxShadow = "";
      }, 240);
    };
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchmove", move, { passive: false });
    window.addEventListener("touchend", end);
    window.addEventListener("touchcancel", end);
    return () => {
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", end);
    };
  }, [ref, enabled]);
}
