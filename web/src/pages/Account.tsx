import { useState } from "react";
import { deleteCloudCopy, dismissConflict, resolveConflict, sendCode, signInWithGoogle, signOut, syncNow, useCloud, verifyCode } from "../cloud";
import { Button, Field, inputCls, Screen, Sheet } from "../components/ui";
import { toast } from "../toast";

const ago = (iso: string | null) => {
  if (!iso) return null;
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "unknown");

/** Sign in with Google or a 6-digit email code. Used in Settings and on the first setup screen. */
export function SignInPanel({ intro }: { intro?: string }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"google" | "send" | "verify" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const run = async (what: "google" | "send" | "verify", fn: () => Promise<unknown>) => {
    setBusy(what); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };
  return (
    <div className="space-y-4">
      {intro && <p className="text-[15px] text-ink/80">{intro}</p>}
      <button type="button" onClick={() => run("google", signInWithGoogle)} disabled={!!busy}
        className="w-full min-h-[52px] rounded-[10px] bg-surface border border-line flex items-center justify-center gap-2.5 text-[16px] font-semibold disabled:opacity-60">
        <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>
        {busy === "google" ? "Opening Google…" : "Continue with Google"}
      </button>
      <div className="flex items-center gap-3 text-[13px] text-muted"><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>
      {!sent ? (
        <div className="space-y-3">
          <Field label="Email">
            <input className={inputCls} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" enterKeyHint="send" placeholder="you@example.com"
              value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && emailOk) void run("send", async () => { await sendCode(email); setSent(true); }); }} />
          </Field>
          <Button className="w-full" kind="secondary" disabled={!emailOk} loading={busy === "send"} onClick={() => run("send", async () => { await sendCode(email); setSent(true); })}>Email me a code</Button>
        </div>
      ) : (
        <div className="space-y-3">
          <Field label={`Code sent to ${email.trim()}`} hint="Check your inbox (and spam) for a 6-digit code.">
            <input className={`${inputCls} tracking-[0.4em] text-[22px] font-semibold text-center`} inputMode="numeric" autoComplete="one-time-code" enterKeyHint="done" placeholder="••••••"
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          </Field>
          <Button className="w-full" disabled={code.length !== 6} loading={busy === "verify"} onClick={() => run("verify", () => verifyCode(email, code))}>Sign in</Button>
          <button type="button" className="w-full min-h-10 text-[14px] font-semibold text-muted" onClick={() => { setSent(false); setCode(""); setError(null); }}>Use a different email</button>
        </div>
      )}
      {error && <p className="text-sm text-bad-text">{error}</p>}
      <p className="text-xs text-muted">Your plan and runs are backed up to your account, so you can get them back on a new phone. Only you can see them.</p>
    </div>
  );
}

/** Settings → Account. */
export function Account() {
  const c = useCloud();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const back = { label: "Settings", to: "/settings" };
  if (!c.user) return <Screen title="Back up & sync" back={back} tabs={false}><SignInPanel intro="Sign in to back up your plan and runs automatically, and pick them up on another phone." /></Screen>;
  return (
    <Screen title="Account" back={back} tabs={false}>
      <div className="rounded-[14px] bg-surface p-4 space-y-1">
        <p className="cap">Signed in as</p>
        <p className="text-[17px] font-semibold break-all">{c.user.email ?? "Your account"}</p>
        <p className="text-[14px] text-muted">
          {c.status === "syncing" ? "Backing up…" : c.status === "error" ? `Couldn't back up: ${c.error}` : c.syncedAt ? `Backed up ${ago(c.syncedAt)}` : "Not backed up yet"}
        </p>
      </div>
      <Button kind="secondary" className="w-full" loading={c.status === "syncing"} onClick={() => void syncNow()}>Back up now</Button>
      <Button kind="secondary" className="w-full" onClick={async () => { await signOut(); toast({ text: "Signed out. Your data stays on this phone." }); }}>Sign out</Button>
      <button className="w-full min-h-11 text-[14px] font-semibold text-bad-text" onClick={() => setConfirmDelete(true)}>Delete my backup from the cloud</button>
      <p className="text-xs text-muted">Signing out keeps everything on this phone. Deleting the backup removes the copy in your account; this phone keeps its data.</p>
      <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete your cloud backup?">
        <p className="text-[15px] text-ink/80">Your plan and runs stay on this phone, but you won't be able to restore them on another one until it backs up again.</p>
        <Button kind="danger" className="w-full" onClick={async () => { await deleteCloudCopy(); setConfirmDelete(false); toast({ text: "Cloud backup deleted" }); }}>Delete backup</Button>
      </Sheet>
    </Screen>
  );
}

/** Both this phone and the account changed separately: let the runner pick. Shown over any screen. */
export function ConflictSheet() {
  const c = useCloud();
  const [busy, setBusy] = useState<"account" | "phone" | null>(null);
  if (!c.conflict) return null;
  const pick = async (k: "account" | "phone") => { setBusy(k); try { await resolveConflict(k); } finally { setBusy(null); } };
  return (
    <Sheet open onClose={dismissConflict} title="Which copy should we keep?">
      <p className="text-[15px] text-ink/80">This phone and your account were both changed separately. Pick the one to keep; the other is replaced.</p>
      {([["account", "From my account", c.conflict.remote.updated_at], ["phone", "On this phone", c.conflict.localSavedAt]] as const).map(([k, label, at]) => (
        <button key={k} type="button" disabled={!!busy} onClick={() => pick(k)}
          className="w-full text-left rounded-[14px] bg-surface border border-line px-4 py-3.5 flex items-center gap-3 disabled:opacity-60">
          <span className="flex-1">
            <span className="block text-[16px] font-semibold">{label}</span>
            <span className="block text-[13px] text-muted">Last changed {when(at)}</span>
          </span>
          {busy === k ? <span className="h-5 w-5 rounded-full border-[2.5px] border-accent border-t-transparent animate-spin" /> : <span aria-hidden="true" className="text-accent-text text-[20px]">›</span>}
        </button>
      ))}
      <p className="text-xs text-muted">Not sure? Close this and decide later; nothing is replaced until you pick.</p>
    </Sheet>
  );
}
