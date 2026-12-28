import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { signedUrl } from '../lib/supabase';

export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'mute';
const toneCls: Record<Tone, string> = {
  ok: 'text-ok bg-ok-bg',
  warn: 'text-warn bg-warn-bg',
  bad: 'text-bad bg-bad-bg',
  info: 'text-primary bg-primary-tint',
  mute: 'text-[#334155] bg-line-soft',
};

export function Chip({ tone = 'mute', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-[3px] text-xs font-bold ${toneCls[tone]}`}>{children}</span>;
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'outline' | 'danger' | 'ghost'; size?: 'sm' | 'md' };
export function Button({ variant = 'outline', size = 'md', className = '', ...rest }: BtnProps) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-xl font-bold transition-colors';
  const sz = size === 'sm' ? 'h-8 px-3 text-xs' : 'h-10 px-4 text-sm';
  const v = {
    primary: 'bg-primary bg-brand text-white hover:bg-none hover:bg-primary-dark border-0',
    outline: 'bg-white text-ink border border-input hover:bg-[#F8FAFC]',
    danger: 'bg-white text-bad border border-[#FECACA] hover:bg-bad-bg',
    ghost: 'bg-transparent text-primary border-0 hover:bg-primary-tint',
  }[variant];
  return <button type="button" className={`${base} ${sz} ${v} ${className}`} {...rest} />;
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-line bg-white ${className}`}>{children}</section>;
}

export function PageHeader({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="m-0 text-2xl font-extrabold">{title}</h1>
        {sub && <p className="mt-1 mb-0 text-sm text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2.5">{actions}</div>}
    </header>
  );
}

export function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="flex h-10 min-w-[220px] items-center gap-2 rounded-xl border border-input bg-white px-3 text-subtle">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="flex-1 border-0 bg-transparent text-sm text-ink outline-none" />
    </label>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-ink">
      {label}
      {children}
    </label>
  );
}

export const inputCls = 'h-[42px] rounded-xl border border-input bg-white px-3 text-sm font-normal text-ink outline-none focus:border-primary';
export const textareaCls = 'rounded-xl border border-input bg-white px-3 py-2.5 text-sm font-normal text-ink outline-none focus:border-primary resize-y';

export function Select({ label, value, onChange, options }: { label?: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  const sel = (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`${inputCls} h-10 min-w-[150px] font-semibold`}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
  if (!label) return sel;
  return <label className="flex flex-col gap-1 text-xs font-semibold text-muted">{label}{sel}</label>;
}

export function Tabs<T extends string>({ items, value, onChange }: { items: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="flex flex-wrap gap-1 rounded-xl bg-[#E9EEF7] p-1">
      {items.map((it) => {
        const on = it.value === value;
        return (
          <button key={it.value} type="button" role="tab" aria-selected={on} onClick={() => onChange(it.value)}
            className={`h-9 rounded-[9px] border-0 px-3.5 text-[13px] font-bold ${on ? 'bg-white text-primary shadow-sm' : 'bg-transparent text-muted'}`}>
            {it.label}
            {it.count ? <span className={`ml-1.5 rounded-full px-[7px] py-px text-[11px] ${on ? 'bg-primary-tint text-primary' : 'bg-[#DDE4F0] text-[#334155]'}`}>{it.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export function Empty({ title, text }: { title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center gap-1 px-6 py-12 text-center">
      <div className="text-[15px] font-bold">{title}</div>
      {text && <div className="text-[13px] text-muted">{text}</div>}
    </div>
  );
}

export function Loading({ text = 'Loading…' }: { text?: string }) {
  return <div className="px-6 py-10 text-center text-sm text-subtle">{text}</div>;
}

export function ErrorBox({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-bad-bg px-4 py-3 text-[13px] text-bad">
      <span>{error}</span>
      {onRetry && <Button size="sm" variant="danger" onClick={onRetry}>Retry</Button>}
    </div>
  );
}

export function EmpCell({ name, code }: { name?: string | null; code?: string | null }) {
  return (
    <div className="flex flex-col">
      <span className="font-semibold">{name || 'Unnamed'}</span>
      {code && <span className="text-xs text-subtle">{code}</span>}
    </div>
  );
}

export function StorageImage({ bucket, path, alt, className = '' }: { bucket: string; path?: string | null; alt: string; className?: string }) {
  // undefined = loading, null = file no longer exists (selfies are deleted after the retention period)
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let ok = true;
    setUrl(undefined);
    signedUrl(bucket, path).then((u) => ok && setUrl(u));
    return () => { ok = false; };
  }, [bucket, path]);
  if (!path) return <div className={`rounded-xl border border-dashed border-input ${className}`} />;
  if (url === undefined) return <div className={`animate-pulse rounded-xl bg-line ${className}`} />;
  if (url === null) return (
    <div title={bucket === 'attendance-evidence' ? 'Selfies are kept for 3 months, then deleted automatically.' : 'File not available.'}
      className={`flex items-center justify-center rounded-xl border border-dashed border-input bg-page p-1 text-center text-[10px] leading-tight text-subtle ${className}`}>
      {bucket === 'attendance-evidence' ? 'Photo removed' : 'Not available'}
    </div>
  );
  return (
    <a href={url} target="_blank" rel="noreferrer" className="block">
      <img src={url} alt={alt} className={`rounded-xl bg-line object-cover ${className}`} />
    </a>
  );
}

export function Stat({ label, value, note, tone }: { label: string; value: ReactNode; note?: ReactNode; tone?: Tone }) {
  const noteCls = tone ? { ok: 'text-ok', warn: 'text-warn-strong', bad: 'text-bad', info: 'text-primary', mute: 'text-subtle' }[tone] : 'text-subtle';
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="text-xs font-semibold text-muted">{label}</div>
      <div className="mt-1.5 text-[26px] font-extrabold leading-tight">{value}</div>
      {note && <div className={`mt-0.5 text-xs ${noteCls}`}>{note}</div>}
    </div>
  );
}

let toastSetter: ((t: { text: string; tone: Tone } | null) => void) | null = null;
export function toast(text: string, tone: Tone = 'ok') {
  toastSetter?.({ text, tone });
}
export function ToastHost() {
  const [t, setT] = useState<{ text: string; tone: Tone } | null>(null);
  useEffect(() => {
    toastSetter = setT;
    return () => { toastSetter = null; };
  }, []);
  useEffect(() => {
    if (!t) return;
    const id = setTimeout(() => setT(null), 3500);
    return () => clearTimeout(id);
  }, [t]);
  if (!t) return null;
  const bg = t.tone === 'bad' ? 'bg-bad' : 'bg-ink';
  return <div role="status" className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-lg ${bg}`}>{t.text}</div>;
}

export function Drawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-[rgba(15,23,42,.35)]" onClick={onClose}>
      <aside role="dialog" aria-label={title} className="flex h-full w-full max-w-[520px] flex-col gap-4 overflow-y-auto bg-white p-6 shadow-xl *:shrink-0" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="m-0 text-lg font-bold">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-white"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg></button>
        </div>
        {children}
      </aside>
    </div>
  );
}
