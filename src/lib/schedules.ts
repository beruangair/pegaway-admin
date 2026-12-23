import { useQuery } from '@tanstack/react-query';
import { supabase, must } from './supabase';
import { todayWib } from './format';

export type PolicyType = 'split' | 'fixed' | 'rotating' | 'flexible';
export type BreakMode = 'tracked' | 'auto_deduct' | 'none';

export interface ScheduleShift {
  id: string;
  code: string;
  name: string;
  start_time_standard: string;
  end_time_standard: string;
  start_time_dst: string;
  end_time_dst: string;
  paired_shift_id: string | null;
  is_active: boolean;
}

export interface WorkSchedule {
  id: string;
  code: string;
  name: string;
  policy_type: PolicyType;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
  workdays: number[];
  break_mode: BreakMode;
  auto_break_minutes: number;
  clock_in_open_before_minutes: number;
  late_tolerance_minutes: number;
  after_break_open_before_minutes: number;
  max_overtime_minutes_per_day: number;
  shifts: ScheduleShift[];
}

interface RawSchedule extends Omit<WorkSchedule, 'shifts'> {
  schedule_version_shifts: { shifts: ScheduleShift | null }[];
}

export interface Assignment {
  employee_id: string;
  schedule_version_id: string;
  effective_from: string;
  effective_to: string | null;
}

export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const POLICY_LABEL: Record<PolicyType, string> = {
  split: 'Split shift',
  fixed: 'Single session',
  rotating: 'Rotating shifts',
  flexible: 'Flexible',
};

export function useWorkSchedules() {
  return useQuery({
    queryKey: ['work-schedules'],
    queryFn: async () => {
      const rows = must(
        await supabase
          .from('schedule_versions')
          .select('*, schedule_version_shifts(shifts(id, code, name, start_time_standard, end_time_standard, start_time_dst, end_time_dst, paired_shift_id, is_active))')
          .order('name'),
      ) as unknown as RawSchedule[];
      return rows.map(({ schedule_version_shifts, ...s }) => ({
        ...s,
        shifts: schedule_version_shifts.map((x) => x.shifts).filter((x): x is ScheduleShift => !!x),
      })) as WorkSchedule[];
    },
  });
}

/** Current (or next upcoming) schedule assignment per employee. */
export function useAssignments() {
  return useQuery({
    queryKey: ['schedule-assignments'],
    queryFn: async () => {
      const today = todayWib();
      const rows = must(
        await supabase
          .from('employee_shift_assignments')
          .select('employee_id, schedule_version_id, effective_from, effective_to')
          .or(`effective_to.is.null,effective_to.gte.${today}`)
          .order('effective_from'),
      ) as Assignment[];
      // Rows are ordered by effective_from. Prefer the latest assignment already in
      // force today; if none has started yet, keep the earliest upcoming one.
      const map = new Map<string, Assignment>();
      for (const a of rows) {
        const prev = map.get(a.employee_id);
        if (!prev) map.set(a.employee_id, a);
        else if (a.effective_from <= today) map.set(a.employee_id, a);
      }
      return map;
    },
  });
}

/** The shift an employee clocks in to: Shift 1 of a split schedule, or the only shift of a single-session schedule. */
export function primaryShift(s: WorkSchedule): ScheduleShift | undefined {
  const pairedTargets = new Set(s.shifts.map((x) => x.paired_shift_id).filter(Boolean));
  return s.shifts.find((x) => x.is_active && x.code !== 'shift_2' && !pairedTargets.has(x.id));
}

export const hm = (t?: string | null) => (t ? t.slice(0, 5).replace(/^00:00$/, '24:00') : '—');

export function workdaysLabel(days: number[]) {
  const d = [...days].sort((a, b) => a - b);
  if (!d.length) return '—';
  const contiguous = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  if (contiguous && d.length > 2) return `${DAY_NAMES[d[0] - 1]}–${DAY_NAMES[d[d.length - 1] - 1]}`;
  return d.map((x) => DAY_NAMES[x - 1]).join(', ');
}

export function hoursLabel(s: WorkSchedule) {
  const p = primaryShift(s);
  if (s.policy_type === 'split') {
    const p2 = s.shifts.find((x) => x.id === p?.paired_shift_id);
    return p && p2 ? `${hm(p.start_time_standard)}–${hm(p.end_time_standard)} + ${hm(p2.start_time_standard)}–${hm(p2.end_time_standard)}` : 'Shift 1 + Shift 2';
  }
  return p ? `${hm(p.start_time_standard)} – ${hm(p.end_time_standard)}` : '—';
}

export function breakLabel(s: WorkSchedule) {
  if (s.break_mode === 'tracked') return 'Recorded in the app';
  if (s.break_mode === 'auto_deduct') return `${s.auto_break_minutes} min deducted automatically`;
  return 'No break';
}

export function scheduleSummary(s: WorkSchedule) {
  return `${hoursLabel(s)} · ${workdaysLabel(s.workdays)}`;
}
