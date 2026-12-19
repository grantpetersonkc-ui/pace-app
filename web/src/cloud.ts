/**
 * Accounts and cloud backup. The phone stays the source of truth while you use it (the app works offline and
 * without an account); when you're signed in, every change is copied to your account a moment later, and a
 * phone with no plan picks yours up when you sign in. If both copies changed separately, you choose.
 *
 * Backend: Supabase (auth + one row per user in `pace_state`, readable only by its owner). Turned on by
 * VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY at build time; without them every account feature stays hidden.
 */
import { useSyncExternalStore } from "react";
import { clearAsyncCache } from "./useAsync";
import { loadState, saveState, lastSaved, type State } from "./storage";

export interface CloudUser { id: string; email: string | null }
export interface Remote { state: State; updated_at: string }

/** What the app needs from a backend; Supabase in production, an in-memory fake in tests. */
export interface CloudBackend {
  getUser(): Promise<CloudUser | null>;
  onAuthChange(cb: (u: CloudUser | null) => void): void;
  signInWithGoogle(): Promise<void>;
  sendCode(email: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<CloudUser>;
  signOut(): Promise<void>;
  fetch(uid: string): Promise<Remote | null>;
  fetchUpdatedAt(uid: string): Promise<string | null>;
  put(uid: string, state: State): Promise<string>;
  remove(uid: string): Promise<void>;
}

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY_ = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const testBackend = () => (window as unknown as { __paceCloudBackend?: CloudBackend }).__paceCloudBackend;
export const cloudEnabled = () => !!testBackend() || (!!URL_ && !!KEY_);

async function supabaseBackend(): Promise<CloudBackend> {
  const { createClient } = await import("@supabase/supabase-js");
  const sb = createClient(URL_!, KEY_!, { auth: { persistSession: true, detectSessionInUrl: true, flowType: "pkce", storageKey: "pace-auth" } });
  const toUser = (u: { id: string; email?: string } | null | undefined): CloudUser | null => (u ? { id: u.id, email: u.email ?? null } : null);
  const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message); };
  return {
    async getUser() { const { data } = await sb.auth.getSession(); return toUser(data.session?.user); },
    onAuthChange(cb) { sb.auth.onAuthStateChange((_e, s) => cb(toUser(s?.user))); },
    async signInWithGoogle() {
      const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin + window.location.pathname } });
      fail(error);
    },
    async sendCode(email) { const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } }); fail(error); },
    async verifyCode(email, code) {
      const { data, error } = await sb.auth.verifyOtp({ email, token: code, type: "email" });
      fail(error);
      return toUser(data.user)!;
    },
    async signOut() { const { error } = await sb.auth.signOut(); fail(error); },
    async fetch(uid) {
      const { data, error } = await sb.from("pace_state").select("state, updated_at").eq("user_id", uid).maybeSingle();
      fail(error);
      return data ? { state: data.state as State, updated_at: data.updated_at as string } : null;
    },
    async fetchUpdatedAt(uid) {
      const { data, error } = await sb.from("pace_state").select("updated_at").eq("user_id", uid).maybeSingle();
      fail(error);
      return (data?.updated_at as string | undefined) ?? null;
    },
    async put(uid, state) {
      const { data, error } = await sb.from("pace_state").upsert({ user_id: uid, state, updated_at: new Date().toISOString() }).select("updated_at").single();
      fail(error);
      return data!.updated_at as string;
    },
    async remove(uid) { const { error } = await sb.from("pace_state").delete().eq("user_id", uid); fail(error); },
  };
}

// ------------------------------------------------------------------ sync state (a tiny store for React)

export type SyncStatus = "off" | "signed-out" | "idle" | "syncing" | "error";
export interface Conflict { remote: Remote; localSavedAt: string | null }
interface Snapshot { status: SyncStatus; user: CloudUser | null; syncedAt: string | null; error: string | null; conflict: Conflict | null; ready: boolean }

const META = "pace-sync";
/** user, when the account copy was last written/read, and a fingerprint of the data at that moment */
interface Meta { user: string; syncedAt: string; hash: string }
const fingerprint = (s: State) => { const t = JSON.stringify(s ?? null); let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return `${t.length}:${h}`; };
/** has this phone's data changed since it last matched the account? (saving the same data doesn't count) */
const isDirty = (m: Meta | null) => !m || fingerprint(loadState()) !== m.hash;
const readMeta = (): Meta | null => { try { return JSON.parse(localStorage.getItem(META) ?? "null"); } catch { return null; } };
const writeMeta = (m: Meta | null) => { try { if (m) localStorage.setItem(META, JSON.stringify(m)); else localStorage.removeItem(META); } catch { /* private mode */ } };

let snap: Snapshot = { status: "off", user: null, syncedAt: readMeta()?.syncedAt ?? null, error: null, conflict: null, ready: false };
const subs = new Set<() => void>();
const set = (patch: Partial<Snapshot>) => { snap = { ...snap, ...patch }; subs.forEach((f) => f()); };
export const useCloud = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => snap);

let backend: CloudBackend | null = null;
let pushTimer: number | undefined;
let busy: Promise<void> = Promise.resolve();
const serial = (fn: () => Promise<void>) => (busy = busy.then(fn, fn));

const hasPlan = (s: State) => !!s && !!(s as { plan?: unknown }).plan;
const same = (a: State, b: State) => JSON.stringify(a) === JSON.stringify(b);

/** Replace this phone's data with the account's copy, then restart the app around it. */
function applyRemote(r: Remote, user: CloudUser) {
  saveState(r.state);
  writeMeta({ user: user.id, syncedAt: r.updated_at, hash: fingerprint(r.state) });
  clearAsyncCache();
  window.location.reload();
}

async function push(user: CloudUser) {
  const local = loadState();
  if (!hasPlan(local) || !backend) return;
  const meta = readMeta();
  // someone else (another phone) saved since we last synced: don't overwrite it, ask
  const remoteAt = await backend.fetchUpdatedAt(user.id);
  if (remoteAt && meta?.user === user.id && remoteAt !== meta.syncedAt) {
    const remote = await backend.fetch(user.id);
    if (remote && !same(remote.state, local)) { set({ conflict: { remote, localSavedAt: lastSaved() }, status: "idle" }); return; }
  }
  const at = await backend.put(user.id, local);
  writeMeta({ user: user.id, syncedAt: at, hash: fingerprint(local) });
  set({ syncedAt: at, status: "idle", error: null });
}

/** Bring this phone and the account into line after sign-in or when the app comes back to the front. */
async function reconcile(user: CloudUser) {
  if (!backend) return;
  set({ status: "syncing", error: null });
  try {
    const remote = await backend.fetch(user.id);
    const local = loadState();
    const meta = readMeta();
    if (!remote) { if (hasPlan(local)) await push(user); else set({ status: "idle" }); return; }
    if (!hasPlan(local)) { applyRemote(remote, user); return; }
    if (same(remote.state, local)) { writeMeta({ user: user.id, syncedAt: remote.updated_at, hash: fingerprint(local) }); set({ status: "idle", syncedAt: remote.updated_at }); return; }
    const mine = meta?.user === user.id;
    if (mine && remote.updated_at === meta!.syncedAt) { await push(user); return; }                 // only this phone changed
    if (mine && !isDirty(meta)) { applyRemote(remote, user); return; }                                 // only the account changed
    set({ status: "idle", conflict: { remote, localSavedAt: lastSaved() } });                           // both changed: ask
  } catch (e) {
    set({ status: "error", error: (e as Error).message });
  }
}

export async function initCloud() {
  if (!cloudEnabled()) { set({ status: "off", ready: true }); return; }
  try {
    backend = testBackend() ?? (await supabaseBackend());
  } catch (e) {
    set({ status: "error", error: (e as Error).message, ready: true });
    return;
  }
  const signedIn = (u: CloudUser | null) => {
    const was = snap.user?.id;
    set({ user: u, status: u ? "idle" : "signed-out", ready: true });
    if (u && u.id !== was) void serial(() => reconcile(u));
  };
  backend.onAuthChange(signedIn);
  signedIn(await backend.getUser().catch(() => null));
  // tidy the address bar after a Google sign-in comes back (?code=...)
  if (window.location.search.includes("code=")) window.history.replaceState(null, "", window.location.pathname + window.location.hash);
  window.addEventListener("pace:changed", () => {
    const u = snap.user;
    if (!u || !isDirty(readMeta())) return;
    window.clearTimeout(pushTimer);
    pushTimer = window.setTimeout(() => void serial(() => push(u).catch((e) => set({ status: "error", error: (e as Error).message }))), 1500);
  });
  document.addEventListener("visibilitychange", () => {
    const u = snap.user;
    if (!u) return;
    if (document.visibilityState === "hidden" && isDirty(readMeta())) { window.clearTimeout(pushTimer); void serial(() => push(u).catch(() => {})); }
    if (document.visibilityState === "visible") void serial(() => reconcile(u));
  });
}

// ------------------------------------------------------------------ actions for the UI

const need = () => { if (!backend) throw new Error("Accounts aren't set up yet"); return backend; };
export const signInWithGoogle = () => need().signInWithGoogle();
export const sendCode = (email: string) => need().sendCode(email.trim());
export const verifyCode = async (email: string, code: string) => { const u = await need().verifyCode(email.trim(), code.trim()); set({ user: u }); await serial(() => reconcile(u)); return u; };
export const syncNow = () => { const u = snap.user; return u ? serial(() => reconcile(u)) : Promise.resolve(); };
export async function signOut() {
  window.clearTimeout(pushTimer);
  const u = snap.user;
  if (u && isDirty(readMeta())) await serial(() => push(u).catch(() => {}));
  await need().signOut();
  writeMeta(null);
  set({ user: null, status: "signed-out", syncedAt: null, conflict: null });
}
export async function deleteCloudCopy() {
  const u = snap.user;
  if (!u) return;
  await need().remove(u.id);
  writeMeta(null);
  set({ syncedAt: null });
}

/** Decide later: hide the question for now; it comes back the next time the app syncs. */
export const dismissConflict = () => set({ conflict: null });

/** Settle a conflict: keep the account's copy (replaces this phone) or this phone's (replaces the account's). */
export async function resolveConflict(keep: "account" | "phone") {
  const u = snap.user, c = snap.conflict;
  if (!u || !c) return;
  set({ conflict: null });
  if (keep === "account") { applyRemote(c.remote, u); return; }
  // treat the account copy as seen, so the push below replaces it instead of asking again
  writeMeta({ user: u.id, syncedAt: c.remote.updated_at, hash: fingerprint(c.remote.state) });
  await serial(() => push(u));
}
