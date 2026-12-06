import { useEffect, type ReactNode } from "react";

export function Screen({ title, left, right, children }: { title?: ReactNode; left?: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-dvh pl-safe pr-safe pb-28">
      <header className="pt-safe sticky top-0 z-20 bg-ink/90 backdrop-blur border-b border-line/60">
        <div className="flex items-center gap-2 px-4 h-12">
          <div className="w-16 flex">{left}</div>
          <h1 className="flex-1 text-center font-semibold truncate">{title}</h1>
          <div className="w-16 flex justify-end">{right}</div>
        </div>
      </header>
      <main className="px-4 pt-4 space-y-4 max-w-xl mx-auto">{children}</main>
    </div>
  );
}

export function Card({ children, className = "", onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className={`block w-full text-left rounded-2xl bg-panel border border-line/70 p-4 ${onClick ? "active:bg-panel-2" : ""} ${className}`}>
      {children}
    </Tag>
  );
}

export function Button({ children, onClick, kind = "primary", disabled, type = "button", className = "" }: {
  children: ReactNode; onClick?: () => void; kind?: "primary" | "secondary" | "ghost" | "danger";
  disabled?: boolean; type?: "button" | "submit"; className?: string;
}) {
  const styles = {
    primary: "bg-accent text-ink font-semibold",
    secondary: "bg-panel-2 text-slate-100 border border-line",
    ghost: "text-accent",
    danger: "bg-rose-500/15 text-rose-300 border border-rose-500/30",
  }[kind];
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`min-h-11 px-4 rounded-xl ${styles} disabled:opacity-40 active:scale-[0.98] transition ${className}`}>
      {children}
    </button>
  );
}

export function Chip({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${className}`}>{children}</span>;
}

export function Spinner() {
  return <div className="flex justify-center py-16"><div className="h-6 w-6 rounded-full border-2 border-line border-t-accent animate-spin" /></div>;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Card className="border-rose-500/40">
      <p className="text-rose-300 text-sm">{message}</p>
      {onRetry && <Button kind="secondary" className="mt-3" onClick={onRetry}>Try again</Button>}
    </Card>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="Close" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-xl mx-auto rounded-t-3xl bg-panel border-t border-line pb-safe max-h-[85dvh] overflow-y-auto">
        <div className="sticky top-0 bg-panel pt-3 pb-2 px-4 border-b border-line/60">
          <div className="mx-auto h-1 w-10 rounded-full bg-line mb-3" />
          <div className="flex items-center">
            <h2 className="flex-1 font-semibold">{title}</h2>
            <button onClick={onClose} className="text-accent min-h-11 px-2">Done</button>
          </div>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

/** Labelled form control. Use `group` when the child is a set of buttons rather than one input. */
export function Field({ label, hint, group, children }: { label: string; hint?: string; group?: boolean; children: ReactNode }) {
  const body = (
    <>
      <span className="block text-sm text-slate-300 mb-1">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
    </>
  );
  return group ? <div role="group" aria-label={label} className="block">{body}</div> : <label className="block">{body}</label>;
}

export const inputCls = "w-full min-h-11 rounded-xl bg-panel-2 border border-line px-3 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-accent";

export function Segmented<T extends string | number>({ value, options, onChange }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="flex rounded-xl bg-panel-2 border border-line p-1 gap-1">
      {options.map((o) => (
        <button key={String(o.value)} type="button" onClick={() => onChange(o.value)}
          className={`flex-1 min-h-9 rounded-lg text-sm ${o.value === value ? "bg-accent text-ink font-semibold" : "text-slate-300"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function DayPicker({ value, onToggle, disabled = [] }: { value: number[]; onToggle: (d: number) => void; disabled?: number[] }) {
  const days = ["M", "T", "W", "T", "F", "S", "S"];
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {days.map((d, i) => {
        const on = value.includes(i);
        const off = disabled.includes(i);
        return (
          <button key={i} type="button" disabled={off} onClick={() => onToggle(i)}
            className={`aspect-square rounded-xl text-sm font-medium border ${on ? "bg-accent text-ink border-accent" : "bg-panel-2 border-line text-slate-300"} disabled:opacity-30`}>
            {d}
          </button>
        );
      })}
    </div>
  );
}
