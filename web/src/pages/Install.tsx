import { Button, Screen } from "../components/ui";
import { back } from "../router";

const STEPS = [
  { t: <>In Safari, tap <b>Share</b> in the toolbar</>, icon: <><path d="M12 3v12M8 7l4-4 4 4" /><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" /></> },
  { t: <>Scroll down and tap <b>Add to Home Screen</b></>, icon: <><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M12 8v8M8 12h8" /></> },
  { t: <>Tap <b>Add</b>, then open Pace from its icon</>, icon: null },
];

export function Install() {
  return (
    <Screen back={{ label: "Settings", to: "/settings" }} cap="One-time setup" title="Put Pace on your Home Screen" tabs={false}>
      <ol className="space-y-2.5">
        {STEPS.map((s, i) => (
          <li key={i} className="rounded-[14px] bg-surface p-4 flex items-center gap-3.5">
            <span className="display text-[30px] text-accent-text w-5">{i + 1}</span>
            <span className="flex-1 text-[15px] leading-snug">{s.t}</span>
            {s.icon && <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{s.icon}</svg>}
          </li>
        ))}
      </ol>
      <div className="flex items-center gap-4 pt-1">
        <div className="flex flex-col items-center gap-1.5">
          <span className="h-16 w-16 rounded-[15px] bg-accent flex items-center justify-center display font-black text-[40px] text-black">P</span>
          <span className="text-xs text-ink/80">Pace</span>
        </div>
        <p className="text-sm text-ink/80 leading-relaxed">Opens full screen like an app and works offline. Its data is separate from Safari's, so set it up from the icon.</p>
      </div>
      <Button className="w-full" onClick={() => back("/settings")}>Done</Button>
    </Screen>
  );
}
