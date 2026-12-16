import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { usePendingCounts } from '../lib/queries';
import { initials } from '../lib/format';
import { ToastHost } from './ui';

const I: Record<string, string> = {
  dashboard: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  attendance: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  monthly: 'M3 4h18v18H3zM16 2v4M8 2v4M3 10h18',
  visits: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  approvals: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  leave: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M17 3l4 4-4 4',
  reimbursements: 'M2 6h20v12H2zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 12h.01M18 12h.01',
  employees: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  locations: 'M1 6v16l7-4 8 4 7-4V2l-7 4-8-4-7 4zM8 2v16M16 6v16',
  schedule: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20',
  announcements: 'M3 11l18-5v12L3 14v-3zM11.6 16.8a3 3 0 1 1-5.8-1.6',
  security: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.8-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.8H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.8-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.8 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.8H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
};

function Item({ to, icon, label, badge, end }: { to: string; icon: string; label: string; badge?: number; end?: boolean }) {
  return (
    <NavLink to={to} end={end}
      className={({ isActive }) => `flex h-10 items-center gap-2.5 rounded-[10px] px-2.5 text-sm ${isActive ? 'bg-primary-tint font-bold text-primary' : 'font-medium text-[#334155] hover:bg-[#F8FAFC] hover:text-ink'}`}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
      <span className="flex-1">{label}</span>
      {badge ? <span className="flex h-5 min-w-[22px] items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-white">{badge}</span> : null}
    </NavLink>
  );
}

function Group({ label }: { label: string }) {
  return <div className="px-2.5 pt-3.5 pb-1.5 text-[11px] font-bold uppercase tracking-[.06em] text-subtle">{label}</div>;
}

export default function Layout() {
  const { name, signOut } = useAuth();
  const { data: c } = usePendingCounts();
  const approvals = c ? c.manual + c.outside + c.overtime : 0;
  return (
    <div className="flex min-h-full flex-wrap bg-page">
      <nav aria-label="Main menu" className="flex w-full flex-col border-r border-line bg-white md:sticky md:top-0 md:h-screen md:w-[248px] md:flex-none">
        <div className="flex items-center gap-2.5 px-5 pt-5 pb-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-primary text-base font-extrabold text-white">P</span>
          <div className="flex flex-col"><span className="text-[15px] font-extrabold">Pegaway</span><span className="text-[11px] text-subtle">Admin · Valeris Studio</span></div>
        </div>
        <div className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-3">
          <Group label="Overview" />
          <Item to="/" end icon={I.dashboard} label="Dashboard" />
          <Group label="Attendance" />
          <Item to="/attendance" icon={I.attendance} label="Daily attendance" />
          <Item to="/monthly" icon={I.monthly} label="Monthly recap" />
          <Item to="/visits" icon={I.visits} label="Client visits" />
          <Group label="Approvals" />
          <Item to="/approvals" icon={I.approvals} label="Approvals" badge={approvals} />
          <Item to="/leave" icon={I.leave} label="Leave" badge={c?.leave} />
          <Item to="/reimbursements" icon={I.reimbursements} label="Reimbursements" badge={c?.reimb} />
          <Group label="People" />
          <Item to="/employees" icon={I.employees} label="Employees" />
          <Item to="/locations" icon={I.locations} label="Work locations" />
          <Item to="/schedule" icon={I.schedule} label="Shifts & holidays" />
          <Group label="System" />
          <Item to="/announcements" icon={I.announcements} label="Announcements" />
          <Item to="/security" icon={I.security} label="Security" />
          <Item to="/settings" icon={I.settings} label="Settings" />
        </div>
        <div className="flex items-center gap-2.5 border-t border-line px-4 py-3.5">
          <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-primary-tint text-[13px] font-bold text-primary">{initials(name)}</span>
          <div className="flex min-w-0 flex-1 flex-col"><span className="truncate text-[13px] font-bold">{name ?? 'Admin'}</span><span className="text-[11px] text-subtle">Admin</span></div>
          <button type="button" aria-label="Sign out" onClick={signOut} className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-line bg-white text-muted hover:text-bad">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>
          </button>
        </div>
      </nav>
      <main className="flex min-w-0 flex-[999_1_560px] flex-col gap-5 px-8 pt-7 pb-10">
        <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
          <Outlet />
        </div>
      </main>
      <ToastHost />
    </div>
  );
}
