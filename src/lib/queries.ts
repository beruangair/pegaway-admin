import { useQuery } from '@tanstack/react-query';
import { supabase, must } from './supabase';

export interface PendingCounts {
  manual: number;
  outside: number;
  overtime: number;
  leave: number;
  reimb: number;
  reimbToPay: number;
}

export function usePendingCounts() {
  return useQuery({
    queryKey: ['pending-counts'],
    refetchInterval: 60_000,
    queryFn: async (): Promise<PendingCounts> => {
      const [req, leave, reimb, toPay] = await Promise.all([
        supabase.from('attendance_requests').select('request_type').eq('status', 'pending'),
        supabase.from('leave_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('reimbursements').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('reimbursements').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
      ]);
      const rows = must(req) as { request_type: string }[];
      const c = (t: string) => rows.filter((r) => r.request_type === t).length;
      return {
        manual: c('manual_clock_in'),
        outside: c('out_of_geofence'),
        overtime: c('overtime'),
        leave: leave.count ?? 0,
        reimb: reimb.count ?? 0,
        reimbToPay: toPay.count ?? 0,
      };
    },
  });
}

export interface DailyRow {
  employee_id: string;
  full_name: string | null;
  employee_code: string | null;
  email: string | null;
  day_status: string;
  session_id: string | null;
  shift1_start: string;
  shift1_end: string;
  shift2_start: string | null;
  expected_clock_out_at: string;
  clock_in_at: string | null;
  break_at: string | null;
  after_break_at: string | null;
  clock_out_at: string | null;
  worked_seconds: number;
  overtime_seconds: number;
  late_minutes: number;
  break_late: boolean;
  is_manual: boolean;
  has_outside: boolean;
  location_name: string | null;
  leave_type: string | null;
  reviewed_at: string | null;
}

export function useDaily(date: string) {
  return useQuery({
    queryKey: ['daily', date],
    refetchInterval: 60_000,
    queryFn: async () => must(await supabase.rpc('admin_daily_attendance', { p_date: date })) as DailyRow[],
  });
}

export const statusMeta: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'info' | 'mute' }> = {
  completed: { label: 'Completed', tone: 'ok' },
  in_progress: { label: 'On duty', tone: 'ok' },
  missing_break: { label: 'Missing Break', tone: 'warn' },
  missing_clock_out: { label: 'Missing Clock Out', tone: 'warn' },
  on_leave: { label: 'On leave', tone: 'info' },
  holiday: { label: 'Holiday', tone: 'info' },
  manual_pending: { label: 'Manual · pending', tone: 'warn' },
  not_started: { label: 'Not clocked in', tone: 'mute' },
  absent: { label: 'Absent', tone: 'bad' },
  not_started_session: { label: 'Not started', tone: 'mute' },
};

export function liveStatus(r: DailyRow): { label: string; tone: 'ok' | 'warn' | 'bad' | 'info' | 'mute' } {
  if (r.day_status === 'in_progress') {
    if (r.shift2_start && r.break_at && !r.after_break_at) return { label: 'On break', tone: 'info' };
    if (r.late_minutes > 0 && !r.break_at) return { label: `On duty · late ${r.late_minutes}m`, tone: 'warn' };
    return { label: 'On duty', tone: 'ok' };
  }
  if (r.day_status === 'completed' && r.late_minutes > 0) return { label: `Late ${r.late_minutes} min`, tone: 'warn' };
  return statusMeta[r.day_status] ?? { label: r.day_status, tone: 'mute' };
}

export interface EmployeeRow {
  id: string; full_name: string | null; email: string | null; phone: string | null; employee_code: string | null; avatar_path: string | null;
  is_active: boolean; role: string | null; role_label: string | null; created_at: string; has_schedule: boolean; schedule_from: string | null;
  primary_location: string | null; location_count: number; last_activity_at: string | null;
}
export function useEmployees() {
  return useQuery({
    queryKey: ['employees'],
    queryFn: async () => must(await supabase.rpc('admin_list_employees')) as EmployeeRow[],
  });
}
export function roleLabel(role: string | null) {
  if (role === 'owner') return 'Owner';
  if (role === 'supervisor') return 'Supervisor';
  return role === 'super_admin' || role === 'admin' ? 'Admin' : 'Employee';
}

export async function adminUsers(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('admin-users', { body });
  if (error) {
    let msg = 'Could not reach the server.';
    try {
      const j = await (error as { context?: Response }).context?.json();
      if (j?.message) msg = j.message;
    } catch { /* ignore */ }
    throw new Error(msg);
  }
  if (!data?.ok) throw new Error(data?.message ?? 'Request failed.');
  return data as { ok: true; user_id?: string; warning?: string };
}
