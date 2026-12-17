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
  window.scrollTo(0, 0);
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
