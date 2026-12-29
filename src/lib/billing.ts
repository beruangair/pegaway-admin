import { useQuery } from '@tanstack/react-query';
import { supabase, must } from './supabase';

export interface Plan { code: string; name: string; max_employees: number | null; monthly_price: number; sort_order: number; is_active: boolean }
export interface Invoice {
  id: string; number: string; organization_id: string; plan_code: string; plan_name: string; max_employees: number | null;
  billing_cycle: 'monthly' | 'yearly'; months_billed: number; months_granted: number; unit_price: number; amount: number;
  period_start: string; period_end: string; issued_at: string; due_date: string; status: 'unpaid' | 'paid' | 'void';
  paid_at: string | null; payment_note: string | null; buyer_name: string; buyer_email: string | null;
}
export interface Seller {
  seller_name: string; seller_address: string | null; seller_tax_id: string | null; seller_email: string | null; seller_phone: string | null;
  bank_name: string | null; bank_account_name: string | null; bank_account_number: string | null;
  invoice_prefix: string; payment_terms_days: number; invoice_note: string | null;
}
export interface MyBilling {
  plan_code: string | null; plan_name: string | null; max_employees: number | null; billing_cycle: 'monthly' | 'yearly' | null;
  paid_until: string | null; grace_ends: string | null; is_founding: boolean; is_active: boolean; deactivation_reason: 'manual' | 'unpaid' | null;
  state: 'ok' | 'grace' | 'expired';
  invoices: Pick<Invoice, 'id' | 'number' | 'amount' | 'status' | 'period_start' | 'period_end' | 'due_date' | 'plan_name' | 'billing_cycle'>[];
}

/** Yearly = pay 10 months, get 12. Mirrors private.pegaway_yearly_months_billed(). */
export const YEARLY_MONTHS_BILLED = 10;
export const GRACE_DAYS = 7;

export const rupiah = (n: number) => `Rp${new Intl.NumberFormat('id-ID').format(Math.round(n))}`;
export const cycleLabel = (c: string | null | undefined) => (c === 'yearly' ? 'Yearly' : c === 'monthly' ? 'Monthly' : '—');

export function usePlans(enabled = true) {
  return useQuery({
    queryKey: ['billing-plans'], enabled,
    queryFn: async () => must(await supabase.from('billing_plans').select('*').order('sort_order')) as Plan[],
  });
}
export function useMyBilling(enabled = true) {
  return useQuery({
    queryKey: ['my-billing'], enabled, staleTime: 60_000,
    queryFn: async () => must(await supabase.rpc('my_billing')) as MyBilling | null,
  });
}
