let TZ = 'Asia/Jakarta';

const TZ_LABELS: Record<string, string> = { 'Asia/Jakarta': 'WIB', 'Asia/Makassar': 'WITA', 'Asia/Jayapura': 'WIT' };
const TZ_OFFSETS: Record<string, number> = { 'Asia/Jakarta': 7, 'Asia/Makassar': 8, 'Asia/Jayapura': 9 };

/** The company's time zone. Set once from my_organization() before pages render. */
export function setOrgTimeZone(tz?: string | null) { if (tz && TZ_LABELS[tz]) TZ = tz; }
export const orgTimeZone = () => TZ;
/** WIB, WITA or WIT */
export const tzLabel = (tz: string = TZ) => TZ_LABELS[tz] ?? 'WIB';
export const tzOffsetHours = () => TZ_OFFSETS[TZ] ?? 7;
export const TIME_ZONE_OPTIONS = [
  { value: 'Asia/Jakarta', label: 'WIB (UTC+7) · Sumatra, Java, West & Central Kalimantan' },
  { value: 'Asia/Makassar', label: 'WITA (UTC+8) · Bali, Nusa Tenggara, Sulawesi, South, East & North Kalimantan' },
  { value: 'Asia/Jayapura', label: 'WIT (UTC+9) · Maluku, Papua' },
];

export function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}

export function addDays(isoDate: string, n: number): string {
  const d = new Date(isoDate + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function fmtTime(ts?: string | null): string {
  if (!ts) return '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ts));
}

export function fmtDateTime(ts?: string | null): string {
  if (!ts) return '—';
  const d = new Date(ts);
  const date = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' }).format(d);
  return `${date} ${fmtTime(ts)}`;
}

/** "2026-12-15" → "Tue, 15 Dec 2026" */
export function fmtDate(isoDate?: string | null, opts: { year?: boolean; weekday?: boolean } = {}): string {
  if (!isoDate) return '—';
  const d = new Date(isoDate.slice(0, 10) + 'T12:00:00Z');
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: opts.weekday === false ? undefined : 'short',
    day: 'numeric',
    month: 'short',
    year: opts.year === false ? undefined : 'numeric',
  }).format(d);
}

export function fmtDuration(seconds?: number | null): string {
  if (seconds == null || seconds <= 0) return '—';
  const m = Math.round(Number(seconds) / 60);
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${h}h ${String(mm).padStart(2, '0')}m`;
}

export function fmtMoney(amount?: number | string | null, currency = 'IDR'): string {
  if (amount == null) return '—';
  const n = Number(amount);
  if (currency === 'IDR') return 'Rp ' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(n);
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n);
}

export function monthLabel(isoMonth: string): string {
  const d = new Date(isoMonth.slice(0, 7) + '-01T12:00:00Z');
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(d);
}

export function initials(name?: string | null): string {
  if (!name) return '?';
  return name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('');
}

export function newKey(): string {
  return crypto.randomUUID();
}

export function csvDownload(filename: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const blob = new Blob(['﻿' + rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
