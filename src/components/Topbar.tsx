import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCrumbDetail } from '../lib/crumbs';
import { useAdminNotifications, whenLabel, type NotifKind } from '../lib/notifications';

type Crumb = { label: string; to?: string };

const CRUMBS: [RegExp, Crumb[]][] = [
  [/^\/$/, [{ label: 'Dashboard' }]],
  [/^\/attendance\/[^/]+/, [{ label: 'Attendance' }, { label: 'Daily attendance', to: '/attendance' }]],
  [/^\/attendance/, [{ label: 'Attendance' }, { label: 'Daily attendance' }]],
  [/^\/monthly/, [{ label: 'Attendance' }, { label: 'Monthly recap' }]],
  [/^\/visits/, [{ label: 'Attendance' }, { label: 'Client visits' }]],
  [/^\/approvals/, [{ label: 'Approvals' }, { label: 'Requests' }]],
  [/^\/leave/, [{ label: 'Approvals' }, { label: 'Leave' }]],
  [/^\/reimbursements/, [{ label: 'Approvals' }, { label: 'Reimbursements' }]],
  [/^\/employees\/[^/]+/, [{ label: 'People' }, { label: 'Employees', to: '/employees' }]],
  [/^\/employees/, [{ label: 'People' }, { label: 'Employees' }]],
  [/^\/locations/, [{ label: 'People' }, { label: 'Work locations' }]],
  [/^\/schedule/, [{ label: 'People' }, { label: 'Schedules' }]],
  [/^\/holidays/, [{ label: 'People' }, { label: 'Holidays' }]],
  [/^\/announcements/, [{ label: 'System' }, { label: 'Announcements' }]],
  [/^\/security/, [{ label: 'System' }, { label: 'Security' }]],
  [/^\/settings/, [{ label: 'System' }, { label: 'Settings' }]],
];

const NI: Record<NotifKind, { d: string; tone: string }> = {
  manual: { d: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3', tone: 'bg-primary-tint text-primary' },
  outside: { d: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6', tone: 'bg-primary-tint text-primary' },
  overtime: { d: 'M13 2 3 14h9l-1 8 10-12h-9l1-8z', tone: 'bg-[#FFF7ED] text-warn-strong' },
  leave: { d: 'M3 4h18v18H3zM16 2v4M8 2v4M3 10h18', tone: 'bg-ok-bg text-ok' },
  reimb: { d: 'M2 6h20v12H2zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6', tone: 'bg-line-soft text-muted' },
  security: { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', tone: 'bg-bad-bg text-bad' },
};

function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = () => { setNow(new Date()); t = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50); };
    t = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    return () => clearTimeout(t);
  }, []);
  return now;
}

function Clocks() {
  const now = useMinuteClock();
  const f = (tz: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, ...o }).format(now);
  const hm = { hour: '2-digit', minute: '2-digit', hour12: false } as const;
  const day = { year: 'numeric', month: '2-digit', day: '2-digit' } as const;
  const wib = f('Asia/Jakarta', hm);
  const us = f('America/Chicago', hm);
  const zone = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', timeZoneName: 'short' }).formatToParts(now).find((p) => p.type === 'timeZoneName')?.value ?? 'CST';
  const otherDay = f('Asia/Jakarta', day) !== f('America/Chicago', day);
  const weekday = f('America/Chicago', { weekday: 'short' });
  const badge = 'flex h-5 items-center rounded-md px-[7px] text-[10px] font-extrabold tracking-[.06em]';
  return (
    <div role="group" aria-label={`Time now: ${wib} WIB, ${us} ${zone}${otherDay ? ' ' + weekday : ''}`}
      className="flex items-center gap-1 rounded-[14px] border border-[#E8EEF8] bg-page p-1">
      <div className="flex h-8 items-center gap-2 rounded-[10px] bg-white pr-2.5 pl-1.5 shadow-[0_1px_2px_rgba(15,23,42,.06)]">
        <span className={`${badge} bg-primary-soft text-primary`}>WIB</span>
        <span className="num text-[15px] font-bold tracking-[-.01em] text-ink">{wib}</span>
      </div>
      <div className="flex h-8 items-center gap-2 rounded-[10px] pr-2.5 pl-1.5">
        <span className={`${badge} bg-[#FFEDD5] text-warn-strong`}>{zone}</span>
        <span className="num text-[15px] font-bold tracking-[-.01em] text-[#334155]">{us}</span>
        {otherDay && <span className="text-[11px] font-semibold text-warn-strong">{weekday}</span>}
      </div>
    </div>
  );
}

function Bell() {
  const { items, unread, markAll, isLoading, error } = useAdminNotifications();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', out);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        className={`relative flex h-10 w-10 items-center justify-center rounded-full ${open ? 'bg-primary-soft text-primary' : 'bg-page text-[#334155] hover:bg-line-soft'}`}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
        {unread > 0 && <span className="absolute top-1 right-[3px] flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-white shadow-[0_0_0_2px_#FFFFFF]">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifications" className="absolute top-[52px] right-0 z-40 w-[380px] max-w-[calc(100vw-32px)] overflow-hidden rounded-2xl border border-line bg-white shadow-[0_16px_40px_rgba(15,23,42,.16)] max-md:left-0 max-md:right-auto">
          <div className="flex items-center justify-between px-4 pt-3.5 pb-2.5">
            <h2 className="m-0 text-[15px] font-extrabold">Notifications</h2>
            {unread > 0 && <button type="button" onClick={markAll} className="py-1.5 text-xs font-bold text-primary">Mark all read</button>}
          </div>
          <div className="flex max-h-[380px] flex-col overflow-y-auto scroll-quiet">
            {isLoading ? <p className="m-0 px-4 py-6 text-center text-[13px] text-subtle">Loading…</p>
              : error ? <p className="m-0 px-4 py-6 text-center text-[13px] text-bad">Couldn't load notifications. Try again in a moment.</p>
              : items.length === 0 ? <p className="m-0 px-4 py-6 text-center text-[13px] text-subtle">You're all caught up.</p>
              : items.map((n) => (
                <Link key={n.id} to={n.to} onClick={() => setOpen(false)}
                  className={`flex items-start gap-3 border-t border-line-soft px-4 py-3 hover:bg-[#F8FAFC] ${n.unread ? 'bg-[#F8FAFF]' : 'bg-white'}`}>
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${NI[n.kind].tone}`}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={NI[n.kind].d} /></svg>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[13px] font-bold text-ink">{n.title}</span>
                    <span className="text-xs leading-snug text-muted">{n.body}</span>
                    <span className="mt-0.5 text-[11px] text-subtle">{whenLabel(n.at)}</span>
                  </span>
                  {n.unread && <span role="img" aria-label="Unread" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />}
                </Link>
              ))}
          </div>
          <Link to="/approvals" onClick={() => setOpen(false)} className="flex h-11 items-center justify-center border-t border-line text-[13px] font-bold text-primary">Open approvals</Link>
        </div>
      )}
    </div>
  );
}

export default function Topbar() {
  const { pathname } = useLocation();
  const detail = useCrumbDetail();
  const match = CRUMBS.find(([re]) => re.test(pathname));
  const crumbs: Crumb[] = [...(match?.[1] ?? [])];
  if (match && /\/[^/]+\/[^/]+/.test(pathname)) crumbs.push({ label: detail ?? '…' });

  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <nav aria-label="Breadcrumb" className="min-w-0">
        <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0 text-[13px]">
          <li className="flex items-center">
            <Link to="/" aria-label="Dashboard" className="flex h-7 w-7 items-center justify-center rounded-lg text-subtle hover:bg-page hover:text-ink">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z" /></svg>
            </Link>
          </li>
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1;
            return (
              <li key={i} className="flex items-center gap-1.5">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#CBD5E1" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
                {c.to && !last
                  ? <Link to={c.to} className="font-medium text-muted hover:text-primary">{c.label}</Link>
                  : <span aria-current={last ? 'page' : undefined} className={last ? 'font-bold text-ink' : 'font-medium text-subtle'}>{c.label}</span>}
              </li>
            );
          })}
        </ol>
      </nav>
      <div className="flex items-center gap-3.5">
        <Bell />
        <span aria-hidden="true" className="h-6 w-px bg-line" />
        <Clocks />
      </div>
    </div>
  );
}
