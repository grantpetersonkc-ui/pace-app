import { useEffect, useRef, useState, type ReactNode } from "react";
import type React from "react";
import { back as goBack, navigate } from "../router";

export function Screen({ title, cap, back, right, children, tabs = true, barTitle }: {
  title?: ReactNode; cap?: ReactNode; back?: { label: string; to: string }; right?: ReactNode; children: ReactNode; tabs?: boolean;
  /** title for the slim bar when the page draws its own big heading */
  barTitle?: ReactNode;
}) {
  const mainRef = useRef<HTMLElement>(null);
  const slim = title ?? barTitle;
  // the big title shrinks into a slim bar once it scrolls out of view, like iOS
  const headRef = useRef<HTMLElement>(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const el = headRef.current ?? mainRef.current?.querySelector("h1");
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setCompact(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [title, barTitle]);
  return (
    <div className={`min-h-dvh pl-safe pr-safe ${tabs ? "pb-20" : "pb-8"}`}>
      {slim && (
        <div aria-hidden={!compact} className={`fixed top-0 inset-x-0 z-30 transition-all duration-200 ease-out ${compact ? "opacity-100" : "opacity-0 -translate-y-1 pointer-events-none"}`}>
          <div className="bg-bg/85 backdrop-blur-xl border-b border-line pt-safe">
            <div className="relative max-w-xl mx-auto h-11 px-2 flex items-center">
              {back && (
                <button type="button" tabIndex={compact ? 0 : -1} onClick={() => goBack(back.to)} className="no-press relative z-[1] inline-flex items-center gap-0.5 min-h-10 px-1 text-[15px] text-accent-text">
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m15 6-6 6 6 6" /></svg>{back.label}
                </button>
              )}
              <span className="absolute inset-x-0 text-center display text-[18px] truncate px-24 pointer-events-none">{slim}</span>
            </div>
          </div>
        </div>
      )}
      <main ref={mainRef} className="px-5 pt-safe max-w-xl mx-auto space-y-4 stagger">
        {back && <BackLink {...back} />}
        {(title || cap || right) && (
          <header ref={headRef} className={`flex items-end justify-between gap-3 ${back ? "" : "pt-6"}`}>
            <div className="min-w-0">
              {cap && <p className="cap">{cap}</p>}
              {title && <h1 className="display text-[38px] font-black mt-1">{title}</h1>}
            </div>
            {right}
          </header>
        )}
        {children}
      </main>
    </div>
  );
}

export function BackLink({ label, to }: { label: string; to: string }) {
  return (
    <button type="button" onClick={() => goBack(to)} className="inline-flex items-center gap-1 min-h-11 text-[15px] text-ink/85 pt-2">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 6-6 6 6 6" /></svg>
      {label}
    </button>
  );
}

export function LinkRow({ to, children, right }: { to: string; children: ReactNode; right?: ReactNode }) {
  return (
    <button type="button" onClick={() => navigate(to)} className="w-full flex items-center justify-between min-h-12 text-[15px] text-left border-b border-line last:border-0">
      <span>{children}</span>
      <span className="flex items-center gap-1 text-muted">{right}<span aria-hidden="true">›</span></span>
    </button>
  );
}

export function Card({ children, className = "", onClick, label }: { children: ReactNode; className?: string; onClick?: () => void; label?: string }) {
  const cls = `block w-full text-left rounded-[14px] bg-surface p-4 ${onClick ? "active:opacity-80" : ""} ${className}`;
  return onClick
    ? <button type="button" aria-label={label} onClick={onClick} className={cls}>{children}</button>
    : <div className={cls}>{children}</div>;
}

export function Button({ children, onClick, kind = "primary", disabled, type = "button", className = "", loading = false }: {
  children: ReactNode; onClick?: () => void; kind?: "primary" | "secondary" | "ghost" | "danger";
  disabled?: boolean; type?: "button" | "submit"; className?: string; loading?: boolean;
}) {
  const styles = {
    primary: "bg-accent text-white display text-[22px] tracking-wide min-h-[52px]",
    secondary: "border border-line text-ink display text-[20px] tracking-wide min-h-[52px]",
    ghost: "text-accent-text font-semibold min-h-11",
    danger: "bg-bad-tint text-bad-text border border-bad/40 font-semibold min-h-11",
  }[kind];
  return (
    <button type={type} onClick={onClick} disabled={disabled || loading} aria-busy={loading || undefined}
      className={`px-4 rounded-[10px] flex items-center justify-center gap-2 ${styles} ${loading ? "disabled:opacity-90" : "disabled:opacity-40"} active:scale-[0.98] transition ${className}`}>
      {loading && <span aria-hidden="true" className="h-[18px] w-[18px] rounded-full border-[2.5px] border-current border-t-transparent animate-spin" />}
      {children}
    </button>
  );
}

export function Chip({ children, onClick, className = "" }: { children: ReactNode; onClick?: () => void; className?: string }) {
  const cls = `inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold bg-raised text-ink ${className}`;
  return onClick ? <button type="button" onClick={onClick} className={cls}>{children}</button> : <span className={cls}>{children}</span>;
}

/** Loading placeholder: shimmering shapes of a screen (or a small spinner when inline). */
export function Spinner({ label, inline = false }: { label?: string; inline?: boolean }) {
  if (inline) return (
    <div className="flex justify-center py-6 spin-delay" role="status" aria-label={label ?? "Loading"}>
      <div className="h-6 w-6 rounded-full border-[3px] border-line border-t-accent animate-spin" />
    </div>
  );
  return (
    <div className="space-y-3 pt-2 spin-delay" role="status" aria-label={label ?? "Loading"}>
      <div className="skel h-28 rounded-2xl" />
      <div className="skel h-16 rounded-xl" />
      <div className="grid grid-cols-3 gap-2"><div className="skel h-16 rounded-xl" /><div className="skel h-16 rounded-xl" /><div className="skel h-16 rounded-xl" /></div>
      <div className="skel h-12 rounded-xl" />
      <div className="skel h-12 rounded-xl w-4/5" />
    </div>
  );
}

/** Shows and hides its children by smoothly growing and collapsing their height. */
export function Presence({ show, children }: { show: boolean; children: ReactNode }) {
  const last = useRef<ReactNode>(children);
  if (show) last.current = children;
  const [open, setOpen] = useState(show);
  const [mounted, setMounted] = useState(show);
  useEffect(() => {
    if (show) { setMounted(true); const r = requestAnimationFrame(() => setOpen(true)); return () => cancelAnimationFrame(r); }
    setOpen(false);
    const t = window.setTimeout(() => setMounted(false), 320);
    return () => window.clearTimeout(t);
  }, [show]);
  if (!mounted) return null;
  return (
    <div className="grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(.2,.8,.2,1)]" style={{ gridTemplateRows: open ? "1fr" : "0fr", opacity: open ? 1 : 0 }}>
      <div className="overflow-hidden min-h-0">{show ? children : last.current}</div>
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-[14px] bg-bad-tint border border-bad/50 p-4">
      <p className="text-bad-text text-sm">{message}</p>
      {onRetry && <Button kind="danger" className="mt-3" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function Note({ tone = "accent", children }: { tone?: "accent" | "bad" | "thr" | "easy"; children: ReactNode }) {
  const t = { accent: "bg-accent-tint text-ink", bad: "bg-bad-tint text-bad-text", thr: "bg-thr-tint text-thr-text", easy: "bg-easy-tint text-easy-text" }[tone];
  return <div className={`rounded-xl px-3.5 py-3 text-sm leading-relaxed ${t}`}>{children}</div>;
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const [dragY, setDragY] = useState(0);
  const start = useRef<number | null>(null);
  useEffect(() => {
    if (open) { setMounted(true); setClosing(false); setDragY(0); return; }
    if (!mounted) return;
    setClosing(true);
    const t = window.setTimeout(() => { setMounted(false); setClosing(false); setDragY(0); }, 230);
    return () => window.clearTimeout(t);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", key); };
  }, [open, onClose]);
  if (!mounted) return null;
  // drag the grabber/header down to dismiss
  const down = (e: React.PointerEvent) => { start.current = e.clientY; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); };
  const move = (e: React.PointerEvent) => { if (start.current != null) setDragY(Math.max(0, e.clientY - start.current)); };
  const up = () => { if (start.current == null) return; start.current = null; if (dragY > 90) onClose(); else setDragY(0); };
  return (
    <div className={`fixed inset-0 z-50 flex items-end ${closing ? "sheet-closing" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="Close" className="sheet-backdrop no-press absolute inset-0 bg-black/70" onClick={onClose} style={{ opacity: dragY ? Math.max(0.2, 1 - dragY / 400) : undefined }} />
      <div className="sheet-panel relative w-full max-w-xl mx-auto rounded-t-3xl bg-bg border-t border-line pb-safe max-h-[88dvh] overflow-y-auto overflow-x-hidden overscroll-contain [touch-action:pan-y]"
        style={{ transform: dragY ? `translateY(${dragY}px)` : undefined, transition: start.current == null && !closing ? "transform .25s cubic-bezier(.2,.8,.2,1)" : "none", ["--drag" as string]: `${dragY}px` }}>
        <div className="sticky top-0 z-10 bg-bg pt-3 pb-2 px-5 border-b border-line select-none cursor-grab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ touchAction: "none" }}>
          <div className="mx-auto h-1 w-10 rounded-full bg-line mb-3" />
          <div className="flex items-center">
            <h2 className="flex-1 display text-[26px]">{title}</h2>
            <button onPointerDown={(e) => e.stopPropagation()} onClick={onClose} className="text-accent-text font-semibold min-h-11 px-2">Close</button>
          </div>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, hint, group, children }: { label: string; hint?: string; group?: boolean; children: ReactNode }) {
  const body = (
    <>
      <span className="cap block mb-2">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted mt-1.5">{hint}</span>}
    </>
  );
  return group ? <div role="group" aria-label={label} className="block">{body}</div> : <label className="block">{body}</label>;
}

export const inputCls = "w-full min-h-12 rounded-[10px] bg-surface border border-line px-3.5 text-ink placeholder:text-dim focus:outline-none focus:border-accent";

export function Segmented<T extends string | number>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label?: string;
}) {
  const n = options.length;
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div role="group" aria-label={label} className="relative flex rounded-[10px] bg-surface p-1 gap-1">
      <span aria-hidden="true" className="absolute top-1 bottom-1 left-1 rounded-lg bg-raised shadow-sm transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)]"
        style={{ width: `calc((100% - 8px - ${(n - 1) * 4}px) / ${n})`, transform: `translateX(calc(${idx} * (100% + 4px)))` }} />
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}
          className={`no-press relative z-[1] flex-1 min-h-10 rounded-lg text-sm font-semibold ${o.value === value ? "text-ink" : "text-muted"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A selectable card: orange outline and tint when picked. */
export function Choice({ on, onClick, title, sub, right, disabled, className = "" }: {
  on: boolean; onClick: () => void; title: ReactNode; sub?: ReactNode; right?: ReactNode; disabled?: boolean; className?: string;
}) {
  return (
    <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick}
      className={`w-full text-left rounded-xl border px-4 py-3 flex items-center gap-3 disabled:opacity-45 ${on ? "border-accent bg-accent-tint" : "border-line bg-surface"} ${className}`}>
      <span className="flex-1 min-w-0">
        <span className={`block text-base font-bold ${on ? "text-accent-text" : ""}`}>{title}</span>
        {sub && <span className="block text-[13px] text-muted mt-0.5 leading-snug">{sub}</span>}
      </span>
      {right}
    </button>
  );
}

export function DayPicker({ value, onToggle, disabled = [], tone = "accent" }: { value: number[]; onToggle: (d: number) => void; disabled?: number[]; tone?: "accent" | "long" }) {
  const days = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
  const onCls = tone === "long" ? "bg-long-tint text-long-text border-long" : "bg-accent-tint text-accent-text border-accent";
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {days.map((d, i) => {
        const on = value.includes(i);
        return (
          <button key={i} type="button" aria-pressed={on} aria-label={["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][i]}
            disabled={disabled.includes(i)} onClick={() => onToggle(i)}
            className={`aspect-square rounded-xl text-sm font-bold border ${on ? onCls : "bg-surface border-line text-muted"} disabled:opacity-30`}>
            {d}
          </button>
        );
      })}
    </div>
  );
}

export function Stat({ label, value, unit, className = "" }: { label: string; value: ReactNode; unit?: string; className?: string }) {
  return (
    <div className={`rounded-xl bg-surface p-3 ${className}`}>
      <p className="text-xs text-muted">{label}</p>
      <p className="display text-[24px] mt-1">{value}{unit && <span className="text-[15px] text-muted"> {unit}</span>}</p>
    </div>
  );
}
