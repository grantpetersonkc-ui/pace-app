import { useEffect, useState } from "react";
import { api, type LevelInfo } from "../api";
import { LevelBadge } from "./LevelBadge";

const seen = () => { try { return Number(localStorage.getItem("pace-level-seen") || 0); } catch { return 0; } };
const setSeen = (n: number) => { try { localStorage.setItem("pace-level-seen", String(n)); } catch { /* ignore */ } };

/** Watches points after every change and celebrates a new level once. */
export function LevelUp() {
  const [lvl, setLvl] = useState<LevelInfo | null>(null);
  useEffect(() => {
    const check = () => api.points().then((p) => {
      const before = seen();
      if (before === 0) { setSeen(p.level.index); return; }    // first look: no fanfare for where you start
      if (p.level.index > before) setLvl(p.level);
      else if (p.level.index < before) setSeen(p.level.index);   // a deleted run can take you back down
    }).catch(() => undefined);
    void check();
    window.addEventListener("pace:changed", check);
    return () => window.removeEventListener("pace:changed", check);
  }, []);
  if (!lvl) return null;
  const close = () => { setSeen(lvl.index); setLvl(null); };
  return (
    <div className="fixed inset-0 z-[70] bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center px-8 text-center text-white" role="dialog" aria-modal="true" aria-label={`Level up: ${lvl.name}`}>
      <div className="relative">
        {Array.from({ length: 18 }, (_, k) => (
          <span key={k} className="welcome-confetti absolute left-1/2 top-1/2 h-2.5 w-1.5 rounded-sm"
            style={{ ["--x" as string]: `${Math.cos(k * 2.1) * (100 + (k % 4) * 25)}px`, ["--y" as string]: `${Math.sin(k * 2.1) * (80 + (k % 3) * 20) - 40}px`,
              ["--r" as string]: `${k * 53}deg`, background: k % 2 ? lvl.colour : "#ffffff", animationDelay: `${0.45 + (k % 5) * 0.05}s` }} />
        ))}
        <span className="ready-glow absolute inset-0 rounded-full blur-2xl" style={{ background: `${lvl.colour}55` }} />
        <div className="ready-fill relative"><LevelBadge index={lvl.index} colour={lvl.colour} size={150} glow /></div>
      </div>
      <p className="ready-line cap mt-8" style={{ color: lvl.colour, animationDelay: ".8s" }}>Level up</p>
      <h1 className="ready-line display font-black text-[48px] leading-none mt-2" style={{ animationDelay: ".95s" }}>You're a {lvl.name}</h1>
      <p className="ready-line text-[16px] text-white/75 mt-3" style={{ animationDelay: "1.15s" }}>
        {lvl.next ? `Level ${lvl.index}. Next up: ${lvl.next.name}. Keep stacking those miles.` : "The top level. Absolutely legendary."}
      </p>
      <button onClick={close} className="ready-line mt-10 w-full max-w-xs min-h-[54px] rounded-xl display text-[22px] text-black" style={{ background: lvl.colour, animationDelay: "1.4s" }}>Let's keep going</button>
    </div>
  );
}
