import { useCallback, useEffect, useState } from "react";
import { api, type Me } from "./api";
import { Spinner } from "./components/ui";
import { TabBar } from "./components/TabBar";
import { Home } from "./pages/Home";
import { Login } from "./pages/Login";
import { Onboarding } from "./pages/Onboarding";
import { Plan } from "./pages/Plan";
import { Settings } from "./pages/Settings";
import { WorkoutDetail } from "./pages/WorkoutDetail";
import { navigate, usePath } from "./router";

export default function App() {
  const path = usePath();
  const [me, setMe] = useState<Me | null>(null);
  const [offline, setOffline] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setMe(await api.me());
      setOffline(false);
    } catch {
      // offline: assume signed in so cached plan/today can show
      setOffline(true);
      setMe({ logged_in: true, onboarded: true, has_plan: true });
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onOut = () => setMe({ logged_in: false });
    window.addEventListener("pace:logged-out", onOut);
    return () => window.removeEventListener("pace:logged-out", onOut);
  }, [refresh]);

  if (!me) return <Spinner />;
  if (!me.logged_in) return <Login onDone={refresh} />;
  if (!me.onboarded || !me.has_plan) return <Onboarding onDone={async () => { await refresh(); navigate("/", true); }} />;

  const workoutMatch = path.match(/^\/workout\/(\d+)$/);
  let page;
  if (workoutMatch) page = <WorkoutDetail id={Number(workoutMatch[1])} />;
  else if (path.startsWith("/plan")) page = <Plan />;
  else if (path.startsWith("/settings")) page = <Settings onLoggedOut={() => setMe({ logged_in: false })} />;
  else page = <Home />;

  return (
    <>
      {offline && <div className="fixed top-0 inset-x-0 z-40 pt-safe bg-amber-500/90 text-ink text-center text-xs py-1">Offline: showing saved data</div>}
      {page}
      <TabBar path={path} />
    </>
  );
}
