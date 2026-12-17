import { useEffect, useRef, useState } from "react";
import type { ToastMsg } from "../toast";

export function Toaster({ raised }: { raised: boolean }) {
  const [t, setTRaw] = useState<ToastMsg | null>(null);
  const [leaving, setLeaving] = useState(false);
  const setT = (m: ToastMsg | null) => {
    if (m) { setLeaving(false); setTRaw(m); return; }
    setLeaving(true);
    window.setTimeout(() => { setTRaw(null); setLeaving(false); }, 180);
  };
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const on = (e: Event) => {
      const m = (e as CustomEvent<ToastMsg>).detail;
      setT(m);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setT(null), m.undo || m.warnings?.length ? 6500 : 3500);
    };
    window.addEventListener("pace:toast", on);
    return () => window.removeEventListener("pace:toast", on);
  }, []);
  if (!t) return null;
  return (
    <div role="status" className="fixed inset-x-0 z-40 px-4 pointer-events-none" style={{ bottom: `calc(env(safe-area-inset-bottom) + ${raised ? 56 : 16}px)` }}>
      <div key={t.text} className={`${leaving ? "toast-out" : "toast-in"} pointer-events-auto max-w-xl mx-auto rounded-xl bg-raised border border-line shadow-2xl shadow-black/50 px-4 py-3 flex items-start gap-3`}>
        <span aria-hidden="true" className={`pop mt-0.5 h-5 w-5 shrink-0 rounded-full flex items-center justify-center text-[12px] font-black ${t.tone === "warn" ? "bg-thr text-black" : "bg-accent text-black"}`}>{t.tone === "warn" ? "!" : "✓"}</span>
        <div className="flex-1 text-sm">
          <p className="font-semibold">{t.text}</p>
          {t.warnings?.map((x, k) => <p key={k} className="text-thr-text mt-1">{x}</p>)}
        </div>
        {t.undo && <button onClick={() => { const u = t.undo!; setT(null); void u(); }} className="text-sm font-bold text-accent-text min-h-9 px-1">Undo</button>}
        <button aria-label="Dismiss" onClick={() => setT(null)} className="text-muted min-h-9 px-1 -mr-1">×</button>
      </div>
    </div>
  );
}
