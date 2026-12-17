export type ToastMsg = { text: string; warnings?: string[]; tone?: "ok" | "warn"; undo?: () => void | Promise<void> };
/** Show a short message above the tab bar. One at a time; the newest replaces the last. */
export function toast(t: ToastMsg) { window.dispatchEvent(new CustomEvent<ToastMsg>("pace:toast", { detail: t })); }
