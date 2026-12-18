/** Small per-device preferences that aren't training data (kept out of the engine state). */
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string | null) => {
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage unavailable */ }
};

export type Theme = "dark" | "light" | "auto";
export function getTheme(): Theme { const t = get("pace-theme"); return t === "dark" || t === "light" ? t : "auto"; }
export function setTheme(t: Theme) {
  set("pace-theme", t === "auto" ? null : t);
  if (t === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
}
/** With "auto", follow the phone: light only when the system asks for it. */
export function applyAutoTheme() {
  if (getTheme() !== "auto") return;
  const mq = window.matchMedia?.("(prefers-color-scheme: light)");
  const apply = () => { if (getTheme() === "auto") document.documentElement.dataset.theme = mq?.matches ? "light" : "dark"; };
  apply();
  mq?.addEventListener?.("change", apply);
}

export const getName = () => get("pace-name") ?? "";
export const setName = (n: string) => set("pace-name", n.trim() || null);
export const recapSeen = () => Number(get("pace-recap-seen") ?? 0);
export const setRecapSeen = (week: number) => set("pace-recap-seen", String(week));

/** Backups: when the last one was made, and a snooze for the reminder on Today. */
export const lastBackup = (): number | null => { try { const v = localStorage.getItem("pace-backup-at"); return v ? Number(v) : null; } catch { return null; } };
export const markBackedUp = () => { try { localStorage.setItem("pace-backup-at", String(Date.now())); } catch { /* ignore */ } };
export const backupSnoozed = () => { try { return Number(localStorage.getItem("pace-backup-snooze") || 0) > Date.now(); } catch { return false; } };
export const snoozeBackup = (days = 7) => { try { localStorage.setItem("pace-backup-snooze", String(Date.now() + days * 864e5)); } catch { /* ignore */ } };

/** The guided tour of Today runs once after onboarding, or again from Settings. */
export const tourPending = () => { try { return localStorage.getItem("pace-tour") === "1"; } catch { return false; } };
export const setTourPending = (on: boolean) => { try { if (on) localStorage.setItem("pace-tour", "1"); else localStorage.removeItem("pace-tour"); } catch { /* private mode */ } };
