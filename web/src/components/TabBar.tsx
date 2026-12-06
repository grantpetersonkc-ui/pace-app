import { navigate } from "../router";

const TABS = [
  { path: "/", label: "Today", icon: "M3 12l9-8 9 8M5 10v10h14V10" },
  { path: "/plan", label: "Plan", icon: "M4 5h16M4 12h16M4 19h10" },
  { path: "/runs", label: "Runs", icon: "M3 17l5-5 4 4 8-8M15 8h5v5" },
  { path: "/settings", label: "Settings", icon: "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" },
];

export function TabBar({ path }: { path: string }) {
  const active = (p: string) => (p === "/" ? path === "/" : path.startsWith(p));
  return (
    <nav className="fixed bottom-0 inset-x-0 z-30 bg-ink/95 backdrop-blur border-t border-line pb-safe pl-safe pr-safe">
      <div className="flex max-w-xl mx-auto">
        {TABS.map((t) => (
          <button key={t.path} onClick={() => navigate(t.path)}
            className={`flex-1 flex flex-col items-center gap-0.5 pt-2 pb-1 min-h-12 ${active(t.path) ? "text-accent" : "text-slate-400"}`}
            aria-current={active(t.path) ? "page" : undefined}>
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d={t.icon} />
            </svg>
            <span className="text-[11px]">{t.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
