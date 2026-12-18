import { useEffect, useState } from "react";
import { back } from "../router";

declare const __BUILD__: string;

/** Screen diagnostics for iPhone Home Screen quirks: numbers plus four bottom bars pinned different ways.
 *  Whichever bar touches the very bottom edge of the screen is the technique that works on this phone. */
export function Debug() {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(t);
  }, []);
  const probe = (css: string) => {
    const d = document.createElement("div");
    d.style.cssText = `position:fixed;left:0;top:0;width:1px;visibility:hidden;${css}`;
    document.body.appendChild(d);
    const h = Math.round(d.getBoundingClientRect().height);
    d.remove();
    return h;
  };
  const vv = window.visualViewport;
  const tab = document.querySelector("nav[aria-label=Main]")?.getBoundingClientRect();
  const rows: [string, string | number][] = [
    ["build", __BUILD__],
    ["standalone", String(window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true)],
    ["screen.height", screen.height],
    ["innerHeight", window.innerHeight],
    ["outerHeight", window.outerHeight],
    ["docEl.clientHeight", document.documentElement.clientHeight],
    ["visualViewport h / top", vv ? `${Math.round(vv.height)} / ${Math.round(vv.offsetTop)}` : "n/a"],
    ["100vh / 100dvh", `${probe("height:100vh")} / ${probe("height:100dvh")}`],
    ["100lvh / 100svh", `${probe("height:100lvh")} / ${probe("height:100svh")}`],
    ["safe top / bottom", `${probe("height:env(safe-area-inset-top)")} / ${probe("height:env(safe-area-inset-bottom)")}`],
    ["scrollY", Math.round(window.scrollY)],
    ["scrollHeight", document.documentElement.scrollHeight],
    ["tab bar bottom", tab ? Math.round(tab.bottom) : "none on this screen"],
  ];
  return (
    <div className="relative bg-bg pl-safe pr-safe" style={{ height: "100lvh", overflow: "hidden" }}>
      <div className="px-5 pt-safe max-w-xl mx-auto">
        <button onClick={() => back("/settings")} className="min-h-11 text-[15px] text-accent-text pt-2">‹ Settings</button>
        <h1 className="display text-[30px] font-black">Screen check</h1>
        <p className="text-[13px] text-muted mt-1">Take a screenshot of this whole screen and send it over.</p>
        <table className="w-full text-[14px] mt-3 tabular">
          <tbody>{rows.map(([k, v]) => <tr key={k} className="border-b border-line"><td className="py-1.5 text-muted">{k}</td><td className="py-1.5 text-right font-semibold">{v}</td></tr>)}</tbody>
        </table>
        <p className="text-[12px] text-muted mt-3">Bars at the bottom: A fixed bottom · B fixed at 100lvh · C fixed at 100dvh · D inside the page</p>
      </div>
      {/* four ways to pin a bar to the bottom, side by side */}
      <div className="fixed left-0 w-1/4 h-10 bg-[#e5484d] text-white font-bold flex items-start justify-center" style={{ bottom: 0 }}>A</div>
      <div className="fixed left-1/4 w-1/4 h-10 bg-[#2f8cff] text-white font-bold flex items-start justify-center" style={{ top: "calc(100lvh - 40px)" }}>B</div>
      <div className="fixed left-2/4 w-1/4 h-10 bg-[#30a46c] text-white font-bold flex items-start justify-center" style={{ top: "calc(100dvh - 40px)" }}>C</div>
      <div className="absolute left-3/4 w-1/4 h-10 bg-[#8e4ec6] text-white font-bold flex items-start justify-center" style={{ bottom: 0 }}>D</div>
    </div>
  );
}
