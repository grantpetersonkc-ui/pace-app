import { useEffect, useState } from "react";

/** Minimal history-API router (no extra dependency). */
export function navigate(to: string, replace = false) {
  if (to === window.location.pathname) return;
  if (replace) window.history.replaceState(null, "", to);
  else window.history.pushState(null, "", to);
  window.dispatchEvent(new Event("pace:navigate"));
  window.scrollTo(0, 0);
}

export function usePath(): string {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const update = () => setPath(window.location.pathname);
    window.addEventListener("popstate", update);
    window.addEventListener("pace:navigate", update);
    return () => {
      window.removeEventListener("popstate", update);
      window.removeEventListener("pace:navigate", update);
    };
  }, []);
  return path;
}

export function back(fallback = "/") {
  if (window.history.length > 1) window.history.back();
  else navigate(fallback, true);
}
