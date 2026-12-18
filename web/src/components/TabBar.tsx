import { useEffect } from "react";
import { navigate } from "../router";

const TABS = [
  { path: "/", label: "Today", icon: <path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /> },
  { path: "/plan", label: "Plan", icon: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></> },
  { path: "/progress", label: "Progress", icon: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /> },
  { path: "/settings", label: "Settings", icon: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></> },
];

const SECTION: Record<string, string> = { "/runs": "/progress", "/recap": "/progress", "/load": "/progress", "/shoes": "/settings", "/goal": "/plan", "/race": "/" };

export function TabBar({ path }: { path: string }) {
  // iOS Home Screen apps sometimes lift pinned bars above the home indicator and won't draw anything
  // of ours in the strip left behind; only the page's base background shows there. Make that orange
  // while the tab bar is on screen so the strip reads as part of the bar.
  useEffect(() => {
    const root = document.documentElement;
    root.style.backgroundColor = "#FF5A1F";
    return () => { root.style.backgroundColor = ""; };
  }, []);
  const root = "/" + (path.split("/")[1] ?? "");
  const active = SECTION[root] ?? (path.startsWith("/workout") || path.startsWith("/run") ? "" : root);
  const onIdx = Math.max(0, TABS.findIndex((t) => active === t.path || (t.path === "/" && (active === "/" || active === ""))));
  return (
    <nav aria-label="Main" style={{ viewTransitionName: "tabbar" }} className="fixed bottom-0 inset-x-0 z-40 bg-[#FF5A1F] text-white pb-safe pl-safe pr-safe shadow-[0_-6px_24px_rgba(0,0,0,.25)]">
      <div className="relative max-w-xl mx-auto grid grid-cols-4 pt-1.5 pb-0.5">
        <span aria-hidden="true" className="absolute -top-px left-0 h-[3px] w-1/4 flex justify-center transition-transform duration-[350ms] ease-[cubic-bezier(.2,.8,.2,1)]"
          style={{ transform: `translateX(${onIdx * 100}%)` }}><span className="h-full w-8 rounded-b-full bg-white" /></span>
        {TABS.map((t) => {
          const on = active === t.path || (t.path === "/" && (active === "/" || active === ""));
          return (
            <button key={t.path} data-tour={`tab-${t.label.toLowerCase()}`} onClick={() => navigate(t.path)} aria-current={on ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-[3px] min-h-9 text-[10px] leading-none font-bold ${on ? "text-white" : "text-white/70"}`}>
              <svg key={on ? "on" : "off"} className={on ? "tab-bump" : ""} aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={on ? 2.6 : 2} strokeLinecap="round" strokeLinejoin="round">{t.icon}</svg>
              {t.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
