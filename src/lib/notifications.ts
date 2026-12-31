import { useCallback, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase, must } from './supabase';
import { fmtDate, fmtMoney, fmtTime, todayWib, addDays, orgTimeZone } from './format';

// Admin notifications are built from data that already exists: requests waiting for review
// and recent blocked mock-location attempts. "Read" is remembered per browser.

export type NotifKind = 'manual' | 'outside' | 'overtime' | 'leave' | 'reimb' | 'security';
export interface Notif { id: string; kind: NotifKind; title: string; body: string; at: string; to: string }

type Emp = { full_name: string | null } | null;
const who = (e: Emp) => e?.full_name ?? 'An employee';
const human = (s?: string | null) => (s ?? '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

const SEEN_KEY = 'pegaway.notifications.seen';
function readSeen() {
  try { return localStorage.getItem(SEEN_KEY) ?? ''; } catch { return ''; }
}

export function whenLabel(ts: string) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: orgTimeZone() }).format(new Date(ts));
  const t = todayWib();
  if (day === t) return `Today · ${fmtTime(ts)}`;
  if (day === addDays(t, -1)) return `Yesterday · ${fmtTime(ts)}`;
  return `${fmtDate(day, { year: false })} · ${fmtTime(ts)}`;
}

export function useAdminNotifications() {
  const q = useQuery({
    queryKey: ['admin-notifications'],
    refetchInterval: 60_000,
    queryFn: async (): Promise<Notif[]> => {
      const since = new Date(Date.now() - 3 * 86400_000).toISOString();
      const [req, leave, reimb, sec] = await Promise.all([
        supabase.from('attendance_requests')
          .select('id, request_type, reason, created_at, employee:profiles!attendance_requests_employee_id_fkey(full_name)')
          .eq('status', 'pending').order('created_at', { ascending: false }).limit(10),
        supabase.from('leave_requests')
          .select('id, leave_type_code, start_date, end_date, created_at, employee:profiles!leave_requests_employee_id_fkey(full_name)')
          .eq('status', 'pending').order('created_at', { ascending: false }).limit(10),
        supabase.from('reimbursements')
          .select('id, category, amount, currency, created_at, employee:profiles!reimbursements_employee_id_fkey(full_name)')
          .eq('status', 'pending').order('created_at', { ascending: false }).limit(10),
        supabase.from('attendance_security_logs')
          .select('id, kind, attempted_event_type, details, created_at, profiles:employee_id(full_name)')
          .eq('kind', 'mock_location').gte('created_at', since).order('created_at', { ascending: false }).limit(10),
      ]);
      const out: Notif[] = [];
      for (const r of must(req) as unknown as { id: string; request_type: string; reason: string | null; created_at: string; employee: Emp }[]) {
        const kind: NotifKind = r.request_type === 'manual_clock_in' ? 'manual' : r.request_type === 'out_of_geofence' ? 'outside' : 'overtime';
        const title = kind === 'manual' ? 'Manual Clock In' : kind === 'outside' ? 'Outside location' : 'Overtime request';
        out.push({ id: 'r' + r.id, kind, title, body: `${who(r.employee)}${r.reason ? ' · ' + r.reason : ''}`, at: r.created_at, to: '/approvals' });
      }
      for (const r of must(leave) as unknown as { id: string; leave_type_code: string; start_date: string; end_date: string; created_at: string; employee: Emp }[]) {
        const range = r.start_date === r.end_date ? fmtDate(r.start_date, { year: false }) : `${fmtDate(r.start_date, { year: false, weekday: false })} – ${fmtDate(r.end_date, { year: false, weekday: false })}`;
        out.push({ id: 'l' + r.id, kind: 'leave', title: 'Leave request', body: `${who(r.employee)} · ${human(r.leave_type_code)}, ${range}`, at: r.created_at, to: '/leave' });
      }
      for (const r of must(reimb) as unknown as { id: string; category: string; amount: number; currency: string; created_at: string; employee: Emp }[]) {
        out.push({ id: 'm' + r.id, kind: 'reimb', title: 'Reimbursement', body: `${who(r.employee)} · ${human(r.category)}, ${fmtMoney(r.amount, r.currency)}`, at: r.created_at, to: '/reimbursements' });
      }
      for (const r of must(sec) as unknown as { id: string; attempted_event_type: string | null; details: { exempt?: boolean } | null; created_at: string; profiles: Emp }[]) {
        if (r.details?.exempt) continue;
        out.push({ id: 's' + r.id, kind: 'security', title: 'Mock location blocked', body: `${who(r.profiles)} · ${r.attempted_event_type ? human(r.attempted_event_type) + ' attempt' : 'attendance attempt'} from a fake GPS app`, at: r.created_at, to: '/security' });
      }
      return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 15);
    },
  });

  const [seen, setSeen] = useState(readSeen);
  const markAll = useCallback(() => {
    const v = new Date().toISOString();
    try { localStorage.setItem(SEEN_KEY, v); } catch { /* storage unavailable */ }
    setSeen(v);
  }, []);
  const items = (q.data ?? []).map((n) => ({ ...n, unread: !seen || n.at > seen }));
  return { items, unread: items.filter((n) => n.unread).length, markAll, isLoading: q.isLoading, error: q.error };
}
