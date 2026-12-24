import { useQuery } from '@tanstack/react-query';
import { supabase, must } from './supabase';

export interface LeaveType { code: string; name: string; requires_attachment: boolean; counts_against_annual: boolean; allows_half_day: boolean; is_active: boolean; sort_order: number }

export function useLeaveTypes() {
  return useQuery({
    queryKey: ['leave-types'],
    queryFn: async () => must(await supabase.from('leave_types').select('code, name, requires_attachment, counts_against_annual, allows_half_day, is_active, sort_order').order('sort_order').order('name')) as LeaveType[],
  });
}

/** "Cuti Menikah!" → "cuti_menikah" (must start with a letter, 2–40 chars). */
export function codeFromName(name: string): string {
  const s = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  return /^[a-z]/.test(s) ? s : `t_${s}`.slice(0, 40);
}
