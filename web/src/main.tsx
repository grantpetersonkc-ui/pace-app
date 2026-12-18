import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import App from "./App";
import "./index.css";

// no service worker inside an embedded preview (claude.ai artifact): it can't be served there
let embedded = true;
try { embedded = window.top !== window; } catch { /* cross-origin parent */ }
if (!embedded) registerSW({ immediate: true });

// iPhone Home Screen apps can stay shifted up after the keyboard closes, which leaves pinned bars
// (the tab bar, bottom buttons) floating above the bottom edge. Re-settle once it's gone.
const isText = (el: Element | null) =>
  (el instanceof HTMLInputElement && !["range", "checkbox", "radio", "button", "submit", "file"].includes(el.type)) || el instanceof HTMLTextAreaElement;
document.addEventListener("focusout", () => {
  window.setTimeout(() => {
    if (isText(document.activeElement)) return;
    const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo(0, Math.min(window.scrollY, max));
  }, 120);
});
window.visualViewport?.addEventListener("resize", () => {
  const vv = window.visualViewport!;
  if (!isText(document.activeElement) && vv.offsetTop > 0) window.scrollTo(0, window.scrollY);
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
