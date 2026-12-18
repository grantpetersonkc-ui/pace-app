import { useEffect, useState } from "react";

/** Tiny hash router: "#plan" <-> "/plan", "#workout-12" <-> "/workout/12".
 *  Hash routes work on any static host and inside a sandboxed artifact frame.
 *  "/settings" is stored as "#app-settings" because claude.ai reserves "#settings". */
const toHash = (path: string) => (path === "/settings" ? "app-settings" : path.replace(/^\//, "").replaceAll("/", "-"));
const toPath = (hash: string) => {
  const h = hash.replace(/^#/, "");
  if (!h) return "/";
  if (h === "app-settings") return "/settings";
  return "/" + h.replaceAll("-", "/");
};

export const currentPath = () => toPath(window.location.hash);

/** The app scrolls inside #root, not the page (see index.css). */
export const scrollToTop = () => { const r = document.getElementById("root"); if (r) r.scrollTop = 0; window.scrollTo(0, 0); };

/** Which way the last navigation went, for page transitions. Browser back / swipe-back counts as "back". */
let dir: "forward" | "back" = "forward";
let pendingForward = false;
export const navDirection = () => dir;

export function navigate(to: string, replace = false) {
  const hash = toHash(to);
  if (hash === window.location.hash.replace(/^#/, "")) return;
  dir = "forward";
  pendingForward = !replace;
  if (replace) window.history.replaceState(null, "", hash ? "#" + hash : window.location.pathname + window.location.search);
  else window.location.hash = hash;
  window.dispatchEvent(new Event("pace:navigate"));
  scrollToTop();
}

export function usePath(): string {
  const [path, setPath] = useState(currentPath());
  useEffect(() => {
    const update = () => setPath(currentPath());
    const onHash = () => { if (!pendingForward) dir = "back"; pendingForward = false; update(); };
    window.addEventListener("hashchange", onHash);
    window.addEventListener("pace:navigate", update);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("pace:navigate", update);
    };
  }, []);
  return path;
}

export function back(fallback = "/") {
  if (window.history.length > 1) { dir = "back"; window.history.back(); }
  else { navigate(fallback, true); dir = "back"; }
}

/** Navigate with the tapped element morphing into its counterpart on the next screen (both carry the same
 *  data-vt name). Phones without View Transitions, or with Reduce Motion on, get the normal slide. */
let morphing = false;
export const isMorphing = () => morphing;
type VTDoc = Document & { startViewTransition?: (cb: () => Promise<void>) => { finished: Promise<void> } };
const canMorph = () => !!(document as VTDoc).startViewTransition && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
function morph(change: () => void, waitFor?: string) {
  const d = document as VTDoc;
  if (!canMorph()) { change(); return; }
  morphing = true;
  // Rendering (and so requestAnimationFrame) is paused while the browser waits for this callback,
  // so poll with timers, and never hold the frozen frame for more than a third of a second.
  const vt = d.startViewTransition!(() => new Promise<void>((resolve) => {
    change();
    const t0 = Date.now();
    const wait = () => {
      const ready = waitFor ? document.querySelector(`[data-vt="${waitFor}"]`) : Date.now() - t0 > 40;
      if (ready || Date.now() - t0 > 320) resolve(); else window.setTimeout(wait, 8);
    };
    window.setTimeout(wait, 0);
  }));
  vt.finished.finally(() => { morphing = false; });
}
export function navigateMorph(to: string, name: string) { morph(() => navigate(to), name); }
export function backMorph(fallback = "/") { morph(() => back(fallback)); }
