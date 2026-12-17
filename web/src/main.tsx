import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import App from "./App";
import "./index.css";

// no service worker inside an embedded preview (claude.ai artifact): it can't be served there
let embedded = true;
try { embedded = window.top !== window; } catch { /* cross-origin parent */ }
if (!embedded) registerSW({ immediate: true });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
