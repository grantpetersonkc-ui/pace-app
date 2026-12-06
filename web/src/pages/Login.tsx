import { useState, type FormEvent } from "react";
import { api } from "../api";
import { Button, inputCls } from "../components/ui";

export function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.login(password);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh flex items-center justify-center px-6 pt-safe pb-safe">
      <form onSubmit={submit} className="w-full max-w-sm space-y-6">
        <div className="text-center space-y-2">
          <img src="/icons/icon-192.png" alt="" className="h-16 w-16 mx-auto rounded-2xl" />
          <h1 className="text-2xl font-bold">Pace</h1>
          <p className="text-slate-400 text-sm">Your running coach</p>
        </div>
        <input type="password" autoComplete="current-password" placeholder="Password" value={password}
          onChange={(e) => setPassword(e.target.value)} className={inputCls} autoFocus />
        {error && <p className="text-sm text-rose-300 text-center">{error}</p>}
        <Button type="submit" className="w-full" disabled={!password || busy}>{busy ? "Signing in…" : "Sign in"}</Button>
      </form>
    </div>
  );
}
