import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useMyOrg } from '../lib/org';
import { rupiah, useMyBilling } from '../lib/billing';
import { fmtDate, setOrgTimeZone } from '../lib/format';
import { useAuth } from '../lib/auth';
import { usePendingCounts } from '../lib/queries';
import { initials, todayWib, addDays } from '../lib/format';
import { supabase, must } from '../lib/supabase';
import { ToastHost } from './ui';
import Topbar from './Topbar';
import { CrumbProvider } from '../lib/crumbs';

const I: Record<string, string> = {
  dashboard: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  attendance: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  monthly: 'M3 4h18v18H3zM16 2v4M8 2v4M3 10h18',
  visits: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  approvals: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  leave: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M17 3l4 4-4 4',
  reimbursements: 'M2 6h20v12H2zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 12h.01M18 12h.01',
  people: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  employees: 'M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10',
  locations: 'M1 6v16l7-4 8 4 7-4V2l-7 4-8-4-7 4zM8 2v16M16 6v16',
  schedule: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  holidays: 'M3 4h18v18H3zM16 2v4M8 2v4M3 10h18M12 13.5l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z',
  announcements: 'M3 11l18-5v12L3 14v-3zM11.6 16.8a3 3 0 1 1-5.8-1.6',
  security: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.8-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.8H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.8-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.8 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.8H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
};

interface Leaf { to: string; label: string; icon: string; badge?: number; end?: boolean }
interface Group { key: string; label: string; icon: string; children: Leaf[] }
type Entry = Leaf | Group;
const isGroup = (e: Entry): e is Group => 'children' in e;

function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

function Badge({ n, strong }: { n?: number; strong?: boolean }) {
  if (!n) return null;
  return <span className={`flex h-5 min-w-[22px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${strong ? 'bg-primary text-white' : 'bg-primary-tint text-primary'}`}>{n}</span>;
}

const STORE_KEY = 'pegaway.sidebar.collapsed';
function readCollapsed() {
  try { return localStorage.getItem(STORE_KEY) === '1'; } catch { return false; }
}
function writeCollapsed(v: boolean) {
  try { localStorage.setItem(STORE_KEY, v ? '1' : '0'); } catch { /* storage unavailable */ }
}

function useDesktop() {
  const q = '(min-width: 768px)';
  const [ok, setOk] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setOk(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return ok;
}

export default function Layout() {
  const { name, signOut, isSuperAdmin, role } = useAuth();
  const { data: org } = useMyOrg();
  setOrgTimeZone(org?.timezone);
  const { data: billing } = useMyBilling(!!org && !org.is_founding);
  const roleText = role === 'super_admin' ? (org?.is_founding ? 'Platform owner' : 'Super Admin') : role === 'owner' ? 'Owner' : 'Admin';
  const { data: c } = usePendingCounts();
  const { pathname } = useLocation();
  const desktop = useDesktop();
  const [pref, setPref] = useState(readCollapsed);
  const collapsed = desktop && pref;

  const tree: { label: string; items: Entry[] }[] = [
    { label: 'Menu', items: [
      { to: '/', end: true, label: 'Dashboard', icon: I.dashboard },
      { key: 'attendance', label: 'Attendance', icon: I.attendance, children: [
        { to: '/attendance', label: 'Daily attendance', icon: I.attendance },
        { to: '/monthly', label: 'Payroll recap', icon: I.monthly },
        { to: '/visits', label: 'Client visits', icon: I.visits },
      ] },
      { key: 'approvals', label: 'Approvals', icon: I.approvals, children: [
        { to: '/approvals', label: 'Requests', icon: I.approvals, badge: c ? c.manual + c.outside + c.overtime : 0 },
        { to: '/leave', label: 'Leave', icon: I.leave, badge: c?.leave },
        { to: '/reimbursements', label: 'Reimbursements', icon: I.reimbursements, badge: c?.reimb },
      ] },
      { key: 'people', label: 'People', icon: I.people, children: [
        { to: '/employees', label: 'Employees', icon: I.employees },
        { to: '/locations', label: 'Work locations', icon: I.locations },
        { to: '/schedule', label: 'Schedules', icon: I.schedule },
        { to: '/holidays', label: 'Holidays', icon: I.holidays },
      ] },
    ] },
    { label: 'System', items: [
      { to: '/announcements', label: 'Announcements', icon: I.announcements },
      { to: '/security', label: 'Security', icon: I.security },
      { to: '/settings', label: 'Settings', icon: I.settings },
      ...(isSuperAdmin && org?.is_founding ? [{ to: '/platform', label: 'Platform', icon: I.people }] : []),
    ] },
  ];

  const isActive = (l: Leaf) => (l.end ? pathname === l.to : pathname === l.to || pathname.startsWith(l.to + '/'));
  const groupOf = (g: Group) => g.children.some(isActive);
  const total = (g: Group) => g.children.reduce((n, l) => n + (l.badge ?? 0), 0);

  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [tip, setTip] = useState<{ text: string; top: number; left: number } | null>(null);
  const [fly, setFly] = useState<{ key: string; top: number; left: number } | null>(null);
  // Open the group that holds the current page whenever the page changes.
  useEffect(() => {
    const g = tree[0].items.find((e) => isGroup(e) && groupOf(e)) as Group | undefined;
    if (g) setOpen((o) => (o[g.key] ? o : { ...o, [g.key]: true }));
    setFly(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Collapsed: tooltip and flyout are drawn with position: fixed so the scrolling menu does not clip them.
  const flyRef = useRef<HTMLDivElement>(null);
  const hover = (el: HTMLElement | null, text: string) => {
    if (!el) return setTip(null);
    const r = el.getBoundingClientRect();
    setTip({ text, top: r.top + r.height / 2, left: r.right + 10 });
  };
  useEffect(() => {
    if (!fly) return;
    const close = (e: MouseEvent) => { if (!flyRef.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest('[data-fly-trigger]')) setFly(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setFly(null); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [fly]);

  const toggle = () => { const v = !pref; setPref(v); writeCollapsed(v); setTip(null); setFly(null); };

  const row = 'flex h-10 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-sm';
  const flyGroup = fly ? (tree[0].items.find((e) => isGroup(e) && e.key === fly.key) as Group | undefined) : undefined;

  if (org && org.is_active === false) {
    return (
      <div className="flex min-h-full items-center justify-center bg-page px-6">
        <div role="alert" className="flex max-w-[440px] flex-col gap-3 rounded-[20px] border border-line bg-white p-8">
          <img src="/brand/pegaway-icon.svg" alt="" className="h-12 w-12" />
          <h1 className="m-0 text-2xl font-extrabold">{org.name} is deactivated</h1>
          {billing?.deactivation_reason === 'unpaid' ? <>
            <p className="m-0 text-sm leading-relaxed text-muted">The subscription ended and the renewal was not paid, so attendance data cannot be viewed and employees cannot record attendance. Your data is kept. Pay the invoice below and Pegaway reactivates the account as soon as the transfer is confirmed.</p>
            {billing.invoices.filter((i) => i.status === 'unpaid').map((i) => (
              <a key={i.id} href={`/invoice/${i.id}`} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-xl border border-line p-3 text-sm no-underline hover:bg-page">
                <span><b className="text-ink">{i.number}</b><span className="block text-xs text-subtle">{i.plan_name} · due {fmtDate(i.due_date, { weekday: false })}</span></span><b className="text-ink">{rupiah(i.amount)}</b>
              </a>
            ))}
            <p className="m-0 text-xs text-subtle">Questions: <a href="mailto:pesan.arif@gmail.com">pesan.arif@gmail.com</a></p>
          </> : <p className="m-0 text-sm leading-relaxed text-muted">This company account is no longer active, so attendance data cannot be viewed and employees cannot record attendance. To reactivate it or to get an export of your data, contact Pegaway at <a href="mailto:pesan.arif@gmail.com">pesan.arif@gmail.com</a>.</p>}
          <button type="button" onClick={signOut} className="mt-2 h-11 rounded-xl border border-input bg-white text-sm font-bold text-ink">Sign out</button>
        </div>
      </div>
    );
  }

  return (
    <CrumbProvider>
    <div className="flex min-h-full flex-wrap bg-page">
      <nav aria-label="Main menu" className={`relative z-20 flex w-full flex-col border-r border-line bg-white md:sticky md:top-0 md:h-screen md:flex-none ${collapsed ? 'md:w-[76px]' : 'md:w-[248px]'}`}>
        {collapsed ? (
          <div className="flex h-[72px] items-center justify-center">
            <img src="/brand/pegaway-icon.svg" alt="Pegaway" className="h-10 w-10 rounded-[10px]" />
          </div>
        ) : (
          <div className="flex h-[72px] items-center px-5">
            <img src="/brand/pegaway-landscape-tight.svg" alt="Pegaway" className="h-[30px] w-auto" />
          </div>
        )}
        <button type="button" onClick={toggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed}
          className="absolute top-[71px] -right-3.5 z-30 hidden h-7 w-7 items-center justify-center rounded-full border border-line bg-white text-[#334155] shadow-[0_2px_6px_rgba(15,23,42,.10)] hover:text-primary md:flex">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={collapsed ? 'm9 18 6-6-6-6' : 'm15 18-6-6 6-6'} /></svg>
        </button>

        <div className={`flex flex-1 flex-col gap-0.5 overflow-y-auto scroll-quiet pb-3 ${collapsed ? 'items-center' : 'px-3'}`} onScroll={() => setTip(null)}>
          {tree.map((sec) => (
            <div key={sec.label} className={`flex flex-col gap-0.5 ${collapsed ? 'items-center' : ''}`}>
              {collapsed
                ? <div className="mx-auto my-3 h-px w-7 bg-line" />
                : <div className="px-2.5 pt-3.5 pb-1.5 text-[11px] font-bold uppercase tracking-[.06em] text-subtle">{sec.label}</div>}
              {sec.items.map((e) => {
                if (!isGroup(e)) {
                  return collapsed ? (
                    <NavLink key={e.to} to={e.to} end={e.end} aria-label={e.label}
                      onMouseEnter={(ev) => hover(ev.currentTarget, e.label)} onMouseLeave={() => setTip(null)}
                      onFocus={(ev) => hover(ev.currentTarget, e.label)} onBlur={() => setTip(null)}
                      className={({ isActive: a }) => `flex h-11 w-11 items-center justify-center rounded-xl ${a ? 'bg-primary text-white' : 'text-muted hover:bg-[#F8FAFC] hover:text-ink'}`}>
                      <Icon d={e.icon} size={20} />
                    </NavLink>
                  ) : (
                    <NavLink key={e.to} to={e.to} end={e.end}
                      className={({ isActive: a }) => `${row} ${a ? 'bg-primary-tint font-bold text-primary' : 'font-medium text-[#334155] hover:bg-[#F8FAFC] hover:text-ink'}`}>
                      <Icon d={e.icon} /><span className="flex-1">{e.label}</span><Badge n={e.badge} strong />
                    </NavLink>
                  );
                }
                const has = groupOf(e);
                const n = total(e);
                const isOpen = !!open[e.key];
                if (collapsed) {
                  const flying = fly?.key === e.key;
                  return (
                    <button key={e.key} type="button" data-fly-trigger aria-label={e.label} aria-expanded={flying} aria-haspopup="menu"
                      onMouseEnter={(ev) => !flying && hover(ev.currentTarget, e.label)} onMouseLeave={() => setTip(null)}
                      onClick={(ev) => {
                        setTip(null);
                        const r = ev.currentTarget.getBoundingClientRect();
                        setFly(flying ? null : { key: e.key, top: r.top - 6, left: r.right + 10 });
                      }}
                      className={`relative flex h-11 w-11 items-center justify-center rounded-xl ${has ? 'bg-primary text-white' : flying ? 'bg-primary-tint text-primary' : 'text-muted hover:bg-[#F8FAFC] hover:text-ink'}`}>
                      <Icon d={e.icon} size={20} />
                      {n > 0 && <span className="absolute top-2 right-2 h-[9px] w-[9px] rounded-full border-2 border-white bg-[#F59E0B]" />}
                    </button>
                  );
                }
                return (
                  <div key={e.key} className="flex flex-col">
                    <button type="button" aria-expanded={isOpen} onClick={() => setOpen({ ...open, [e.key]: !isOpen })}
                      className={`${row} ${has ? 'font-bold text-primary' : 'font-medium text-[#334155] hover:bg-[#F8FAFC] hover:text-ink'}`}>
                      <Icon d={e.icon} />
                      <span className="flex-1 text-left">{e.label}</span>
                      {!isOpen && <Badge n={n} strong />}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`text-subtle transition-transform ${isOpen ? 'rotate-180' : ''}`}><path d="m6 9 6 6 6-6" /></svg>
                    </button>
                    {isOpen && (
                      <div className="mt-0.5 mb-1.5 ml-[19px] flex flex-col gap-0.5 border-l-[1.5px] border-line pl-3">
                        {e.children.map((l) => (
                          <NavLink key={l.to} to={l.to}
                            className={({ isActive: a }) => `flex h-9 items-center gap-2 rounded-[9px] px-2.5 text-[13px] ${a ? 'bg-primary-tint font-bold text-primary' : 'font-medium text-muted hover:bg-[#F8FAFC] hover:text-ink'}`}>
                            {({ isActive: a }) => <><span className="flex-1">{l.label}</span><Badge n={l.badge} strong={a} /></>}
                          </NavLink>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>


        {collapsed ? (
          <div className="flex flex-col items-center gap-2.5 border-t border-line py-3.5">
            <span role="img" aria-label={`${name ?? 'Admin'}, ${roleText}`} className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-primary-tint text-[13px] font-bold text-primary">{initials(name)}</span>
            <button type="button" aria-label="Sign out" onClick={signOut} className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-line bg-white text-muted hover:text-bad">
              <Icon d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" size={16} />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 border-t border-line px-4 py-3.5">
            <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-primary-tint text-[13px] font-bold text-primary">{initials(name)}</span>
            <div className="flex min-w-0 flex-1 flex-col"><span className="truncate text-[13px] font-bold">{name ?? 'Admin'}</span><span className="truncate text-[11px] text-subtle">{roleText}{org && !org.is_founding ? ` · ${org.name}` : ''}</span></div>
            <button type="button" aria-label="Sign out" onClick={signOut} className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-line bg-white text-muted hover:text-bad">
              <Icon d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" size={16} />
            </button>
          </div>
        )}
      </nav>

      {collapsed && tip && (
        <span role="tooltip" style={{ top: tip.top, left: tip.left }}
          className="pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-[7px] text-xs font-semibold text-white shadow-[0_6px_16px_rgba(15,23,42,.18)]">
          {tip.text}
        </span>
      )}
      {collapsed && fly && flyGroup && (
        <div ref={flyRef} role="menu" aria-label={flyGroup.label} style={{ top: fly.top, left: fly.left }}
          className="fixed z-50 flex w-56 flex-col gap-0.5 rounded-[14px] border border-line bg-white p-2 shadow-[0_12px_32px_rgba(15,23,42,.14)]">
          <div className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-[.06em] text-subtle">{flyGroup.label}</div>
          {flyGroup.children.map((l) => (
            <NavLink key={l.to} to={l.to} role="menuitem" onClick={() => setFly(null)}
              className={({ isActive: a }) => `flex h-[38px] items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] ${a ? 'bg-primary font-bold text-white' : 'font-medium text-[#334155] hover:bg-[#F8FAFC]'}`}>
              {({ isActive: a }) => <><Icon d={l.icon} size={16} /><span className="flex-1">{l.label}</span>{l.badge ? <span className={`flex h-5 min-w-[22px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${a ? 'bg-white text-primary' : 'bg-primary-tint text-primary'}`}>{l.badge}</span> : null}</>}
            </NavLink>
          ))}
        </div>
      )}

      <div className="flex min-w-0 flex-[999_1_560px] flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-white/[.88] px-8 py-2.5 backdrop-blur-[10px]">
          <Topbar />
        </header>
        <main className="flex flex-col gap-5 px-8 pt-7 pb-10">
          <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
            {billing?.state === 'grace' && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warn/40 bg-warn-bg px-4 py-3 text-sm text-warn-strong">
                <span><b>Subscription ended on {fmtDate(billing.paid_until, { weekday: false })}.</b> Pay the renewal by {fmtDate(billing.grace_ends, { weekday: false })} to keep {org?.name} active; after that, employees can no longer record attendance.</span>
                {billing.invoices.find((i) => i.status === 'unpaid') && <a href={`/invoice/${billing.invoices.find((i) => i.status === 'unpaid')!.id}`} target="_blank" rel="noreferrer" className="font-bold">Open invoice</a>}
              </div>
            )}
            <Outlet />
          </div>
        </main>
      </div>
      <ToastHost />
    </div>
    </CrumbProvider>
  );
}
