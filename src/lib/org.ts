import { useQuery } from '@tanstack/react-query';
import { supabase, must } from './supabase';

export interface MyOrg { id: string; name: string; plan: 'free' | 'paid'; max_employees: number | null; employees: number; is_founding: boolean; is_active: boolean; timezone: string }

export function useMyOrg() {
  return useQuery({
    queryKey: ['my-org'],
    staleTime: 60_000,
    queryFn: async () => (must(await supabase.rpc('my_organization')) as MyOrg[])[0] ?? null,
  });
}
export const planLabel = (o: Pick<MyOrg, 'plan' | 'max_employees'>) =>
  `${o.plan === 'paid' ? 'Paid' : 'Free'} plan · ${o.max_employees == null ? 'unlimited employees' : `up to ${o.max_employees} employee${o.max_employees === 1 ? '' : 's'}`}`;
export const isFull = (o?: MyOrg | null) => !!o && o.max_employees != null && o.employees >= o.max_employees;
