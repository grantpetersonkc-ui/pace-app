/** All app data lives on this device as one JSON document. */
const KEY = "pace-state-v1";

export type State = Record<string, unknown> | null;

export function loadState(): State {
  const raw = localStorage.getItem(KEY);
  return raw ? (JSON.parse(raw) as State) : null;
}

export function saveState(state: State) {
  if (state === null) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, JSON.stringify(state));
  localStorage.setItem(KEY + ":saved", new Date().toISOString());
}

export function lastSaved(): string | null {
  return localStorage.getItem(KEY + ":saved");
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export function downloadBackup(state: State) {
  const blob = new Blob([JSON.stringify(state, null, 1)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `pace-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
