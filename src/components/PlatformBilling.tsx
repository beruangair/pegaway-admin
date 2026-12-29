import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { addDays, fmtDate, todayWib } from '../lib/format';
import { cycleLabel, rupiah, usePlans, YEARLY_MONTHS_BILLED, type Invoice, type Plan, type Seller } from '../lib/billing';
import { Button, Card, Chip, Drawer, Empty, Field, inputCls, Loading, toast } from './ui';

export interface BillingOrg { id: string; name: string; paid_until: string | null; billing_plan_code: string | null; billing_cycle: string | null }

const d = (x: string | null) => (x ? fmtDate(x.slice(0, 10), { weekday: false }) : '—');
const invTone = (s: Invoice['status']) => (s === 'paid' ? 'ok' : s === 'void' ? 'mute' : 'warn') as 'ok' | 'mute' | 'warn';

/** Drawer: create an invoice for one company. */
export function CreateInvoiceDrawer({ org, onClose }: { org: BillingOrg | null; onClose: () => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const plans = usePlans(!!org);
  const paid = (plans.data ?? []).filter((p) => p.is_active && p.code !== 'free');
  const [f, setF] = useState({ plan: '', cycle: 'monthly' as 'monthly' | 'yearly', custom: '' });
  useEffect(() => { if (org) setF({ plan: org.billing_plan_code && org.billing_plan_code !== 'free' ? org.billing_plan_code : 'starter', cycle: (org.billing_cycle as 'monthly' | 'yearly') ?? 'monthly', custom: '' }); }, [org]);
  const plan = paid.find((p) => p.code === f.plan);
  const price = plan?.code === 'custom' ? Number(f.custom || 0) : plan?.monthly_price ?? 0;
  const billed = f.cycle === 'yearly' ? YEARLY_MONTHS_BILLED : 1;
  const granted = f.cycle === 'yearly' ? 12 : 1;
  const today = todayWib();
  const start = org?.paid_until && addDays(org.paid_until, 1) > today ? addDays(org.paid_until, 1) : today;
  const create = useMutation({
    // Browsers block tabs opened after an await, so the tab is opened on click and pointed at the invoice afterwards.
    mutationFn: async (tab: Window | null) => ({ tab, id: must(await supabase.rpc('platform_create_invoice', { p_org: org!.id, p_plan_code: f.plan, p_cycle: f.cycle, p_custom_monthly_price: plan?.code === 'custom' ? price : null })) as string }),
    onSuccess: ({ tab, id }) => {
      toast('Invoice created');
      qc.invalidateQueries({ queryKey: ['platform-invoices'] }); qc.invalidateQueries({ queryKey: ['platform-orgs'] });
      onClose();
      if (tab && !tab.closed) tab.location.href = `/invoice/${id}`; else nav(`/invoice/${id}`);
    },
    onError: (e, tab) => { tab?.close(); toast(friendlyError(e), 'bad'); },
  });
  return (
    <Drawer open={org != null} onClose={onClose} title={org ? `New invoice · ${org.name}` : ''}>
      {org && (plans.isLoading ? <Loading /> : <>
        <Field label="Plan"><select value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })} className={inputCls}>
          {paid.map((p) => <option key={p.code} value={p.code}>{p.name} · {p.max_employees == null ? 'unlimited' : `≤${p.max_employees}`} employees{p.code === 'custom' ? '' : ` · ${rupiah(p.monthly_price)}/mo`}</option>)}
        </select></Field>
        {plan?.code === 'custom' && <Field label="Monthly price (Rp)"><input type="number" min={1} value={f.custom} onChange={(e) => setF({ ...f, custom: e.target.value })} className={inputCls} /></Field>}
        <Field label="Billing cycle"><select value={f.cycle} onChange={(e) => setF({ ...f, cycle: e.target.value as 'monthly' | 'yearly' })} className={inputCls}>
          <option value="monthly">Monthly · 1 month</option><option value="yearly">Yearly · pay {YEARLY_MONTHS_BILLED} months, get 12</option>
        </select></Field>
        <div className="rounded-xl bg-page p-4 text-sm">
          <div className="flex justify-between"><span className="text-muted">Period</span><b>{d(start)} – {d(addDays(new Date(Date.UTC(+start.slice(0, 4), +start.slice(5, 7) - 1 + granted, +start.slice(8, 10))).toISOString().slice(0, 10), -1))}</b></div>
          <div className="flex justify-between"><span className="text-muted">{billed} × {rupiah(price)}</span><b className="text-base">{rupiah(price * billed)}</b></div>
          <p className="m-0 mt-2 text-xs text-subtle">The plan and its employee limit apply when you mark the invoice as paid.</p>
        </div>
        <Button variant="primary" disabled={!plan || price <= 0 || create.isPending} onClick={() => create.mutate(window.open('about:blank', '_blank'))}>Create &amp; open invoice</Button>
      </>)}
    </Drawer>
  );
}

/** Invoices list with mark-paid / void. */
export function InvoicesCard({ orgNames }: { orgNames: Record<string, string> }) {
  const qc = useQueryClient();
  const inv = useQuery({ queryKey: ['platform-invoices'], queryFn: async () => must(await supabase.rpc('platform_list_invoices', { p_org: null })) as Invoice[] });
  const [pay, setPay] = useState<{ inv: Invoice; date: string; note: string } | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['platform-invoices'] }); qc.invalidateQueries({ queryKey: ['platform-orgs'] }); };
  const markPaid = useMutation({
    mutationFn: async (p: NonNullable<typeof pay>) => must(await supabase.rpc('platform_mark_invoice_paid', { p_invoice: p.inv.id, p_paid_on: p.date, p_note: p.note })),
    onSuccess: () => { toast('Marked as paid · plan and paid-until updated'); setPay(null); refresh(); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const voidInv = useMutation({
    mutationFn: async (id: string) => must(await supabase.rpc('platform_void_invoice', { p_invoice: id })),
    onSuccess: () => { toast('Invoice voided'); refresh(); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const today = todayWib();
  return (
    <Card className="overflow-hidden">
      <div className="px-4 pt-4 pb-3"><h2 className="m-0 text-base font-bold">Invoices</h2><p className="mt-0.5 mb-0 text-xs text-subtle">Create one from a company's row. Mark it paid when the transfer arrives.</p></div>
      {inv.isLoading ? <Loading /> : (inv.data ?? []).length === 0 ? <Empty title="No invoices yet" /> : (
        <table className="t">
          <thead><tr><th scope="col" style={{ width: '16%' }}>Number</th><th scope="col" style={{ width: '22%' }}>Company</th><th scope="col" style={{ width: '20%' }}>Plan · period</th><th scope="col" className="text-right" style={{ width: '12%' }}>Amount</th><th scope="col" style={{ width: '12%' }}>Status</th><th scope="col" style={{ width: '18%' }}><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {inv.data!.map((i) => (
              <tr key={i.id}>
                <th scope="row" className="num font-bold">{i.number}<div className="text-[11px] font-normal text-subtle">Issued {d(i.issued_at)}</div></th>
                <td>{orgNames[i.organization_id] ?? i.buyer_name}</td>
                <td className="text-xs"><b>{i.plan_name}</b> · {cycleLabel(i.billing_cycle)}<div className="text-subtle">{d(i.period_start)} – {d(i.period_end)}</div></td>
                <td className="num text-right font-semibold">{rupiah(i.amount)}</td>
                <td><Chip tone={i.status === 'unpaid' && i.due_date < today ? 'bad' : invTone(i.status)}>{i.status === 'unpaid' && i.due_date < today ? 'Overdue' : i.status === 'paid' ? 'Paid' : i.status === 'void' ? 'Void' : 'Unpaid'}</Chip>
                  <div className="text-[11px] text-subtle">{i.status === 'paid' ? `on ${d(i.paid_at)}` : i.status === 'unpaid' ? `due ${d(i.due_date)}` : ''}</div></td>
                <td className="text-right">
                  <Link to={`/invoice/${i.id}`} target="_blank" className="mr-2 text-[13px] font-semibold">Open</Link>
                  {i.status === 'unpaid' && <><Button size="sm" variant="ghost" onClick={() => setPay({ inv: i, date: today, note: '' })}>Mark paid</Button>
                    <Button size="sm" variant="ghost" className="text-bad" onClick={() => confirm(`Void ${i.number}?`) && voidInv.mutate(i.id)}>Void</Button></>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Drawer open={pay != null} onClose={() => setPay(null)} title={pay ? `Mark ${pay.inv.number} as paid` : ''}>
        {pay && <>
          <p className="m-0 text-sm text-muted">{rupiah(pay.inv.amount)} from {orgNames[pay.inv.organization_id] ?? pay.inv.buyer_name}. The company moves to <b className="text-ink">{pay.inv.plan_name}</b> ({pay.inv.max_employees == null ? 'unlimited' : `up to ${pay.inv.max_employees}`} employees), active until <b className="text-ink">{d(pay.inv.period_end)}</b>. If it was deactivated for non-payment, it is reactivated.</p>
          <Field label="Payment received on"><input type="date" value={pay.date} max={today} onChange={(e) => setPay({ ...pay, date: e.target.value })} className={inputCls} /></Field>
          <Field label="Note (optional)"><input value={pay.note} placeholder="e.g. BCA transfer, ref 123" onChange={(e) => setPay({ ...pay, note: e.target.value })} className={inputCls} /></Field>
          <Button variant="primary" disabled={!pay.date || markPaid.isPending} onClick={() => markPaid.mutate(pay)}>Confirm payment</Button>
        </>}
      </Drawer>
    </Card>
  );
}

/** Plans (prices) and the seller details printed on invoices. */
export function BillingSettingsCard() {
  const qc = useQueryClient();
  const plans = usePlans();
  const seller = useQuery({ queryKey: ['billing-settings'], queryFn: async () => must(await supabase.rpc('platform_get_billing_settings')) as Seller });
  const [edit, setEdit] = useState<Plan | null>(null);
  const [s, setS] = useState<Seller | null>(null);
  const savePlan = useMutation({
    mutationFn: async (p: Plan) => must(await supabase.rpc('platform_save_plan', { p_code: p.code, p_name: p.name, p_max_employees: p.max_employees, p_monthly_price: p.monthly_price, p_is_active: p.is_active })),
    onSuccess: () => { toast('Plan saved'); setEdit(null); qc.invalidateQueries({ queryKey: ['billing-plans'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const saveSeller = useMutation({
    mutationFn: async (v: Seller) => must(await supabase.rpc('platform_save_billing_settings', { p: v })),
    onSuccess: () => { toast('Billing details saved'); setS(null); qc.invalidateQueries({ queryKey: ['billing-settings'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const missing = seller.data && (!seller.data.bank_name || !seller.data.bank_account_number);
  const field = (k: keyof Seller, label: string, ph = '', textarea = false) => (
    <Field label={label}>{textarea
      ? <textarea rows={3} value={(s?.[k] as string) ?? ''} placeholder={ph} onChange={(e) => setS({ ...s!, [k]: e.target.value })} className={`${inputCls} h-auto py-2`} />
      : <input value={(s?.[k] as string | number) ?? ''} placeholder={ph} onChange={(e) => setS({ ...s!, [k]: k === 'payment_terms_days' ? Number(e.target.value) : e.target.value })} className={inputCls} />}</Field>
  );
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 pt-4 pb-3">
        <div><h2 className="m-0 text-base font-bold">Plans &amp; billing details</h2><p className="mt-0.5 mb-0 text-xs text-subtle">Monthly prices. Yearly invoices charge {YEARLY_MONTHS_BILLED} months for 12.</p></div>
        <Button variant={missing ? 'primary' : undefined} onClick={() => seller.data && setS({ ...seller.data })}>{missing ? 'Add bank details' : 'Billing details'}</Button>
      </div>
      {missing && <div role="alert" className="mx-4 mb-3 rounded-xl bg-warn-bg px-3 py-2 text-xs text-warn-strong">Add your bank account before sending invoices; it is printed on every invoice.</div>}
      {plans.isLoading ? <Loading /> : (
        <table className="t">
          <thead><tr><th scope="col" style={{ width: '30%' }}>Plan</th><th scope="col" className="text-center" style={{ width: '20%' }}>Employees</th><th scope="col" className="text-right" style={{ width: '20%' }}>Monthly</th><th scope="col" className="text-right" style={{ width: '20%' }}>Yearly</th><th scope="col" style={{ width: '10%' }}><span className="sr-only">Edit</span></th></tr></thead>
          <tbody>
            {(plans.data ?? []).map((p) => (
              <tr key={p.code} className={p.is_active ? '' : 'opacity-50'}>
                <th scope="row" className="font-semibold">{p.name}{!p.is_active && <span className="ml-2 text-xs text-subtle">off</span>}</th>
                <td className="num text-center">{p.max_employees == null ? 'Unlimited' : `≤ ${p.max_employees}`}</td>
                <td className="num text-right">{p.code === 'custom' ? 'per invoice' : rupiah(p.monthly_price)}</td>
                <td className="num text-right text-muted">{p.code === 'custom' || p.code === 'free' ? '—' : rupiah(p.monthly_price * YEARLY_MONTHS_BILLED)}</td>
                <td className="text-right">{p.code !== 'free' && <Button size="sm" variant="ghost" onClick={() => setEdit({ ...p })}>Edit</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Drawer open={edit != null} onClose={() => setEdit(null)} title={edit ? `Plan · ${edit.name}` : ''}>
        {edit && <>
          <Field label="Name"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={inputCls} /></Field>
          <Field label="Employee limit (empty = unlimited)"><input type="number" min={1} value={edit.max_employees ?? ''} onChange={(e) => setEdit({ ...edit, max_employees: e.target.value === '' ? null : Number(e.target.value) })} className={inputCls} /></Field>
          {edit.code !== 'custom' && <Field label="Monthly price (Rp)"><input type="number" min={0} step={1000} value={edit.monthly_price} onChange={(e) => setEdit({ ...edit, monthly_price: Number(e.target.value) })} className={inputCls} /></Field>}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={edit.is_active} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} /> Offered for new invoices</label>
          <p className="m-0 text-xs text-subtle">Changing a price affects new invoices only. Existing invoices keep their amount.</p>
          <Button variant="primary" disabled={!edit.name.trim() || savePlan.isPending} onClick={() => savePlan.mutate(edit)}>Save plan</Button>
        </>}
      </Drawer>
      <Drawer open={s != null} onClose={() => setS(null)} title="Billing details">
        {s && <>
          <p className="m-0 text-xs text-subtle">Printed on every invoice. Only you can see and change these.</p>
          {field('seller_name', 'Seller name', 'Valeris Studio')}
          {field('seller_address', 'Address', '', true)}
          {field('seller_tax_id', 'NPWP (optional)')}
          <div className="grid grid-cols-2 gap-3">{field('seller_email', 'Email', 'pesan.arif@gmail.com')}{field('seller_phone', 'Phone / WhatsApp')}</div>
          {field('bank_name', 'Bank', 'e.g. BCA')}
          {field('bank_account_number', 'Account number')}
          {field('bank_account_name', 'Account holder name')}
          <div className="grid grid-cols-2 gap-3">{field('invoice_prefix', 'Invoice prefix', 'PGW')}{field('payment_terms_days', 'Pay within (days)', '7')}</div>
          {field('invoice_note', 'Note on invoices (optional)', '', true)}
          <Button variant="primary" disabled={saveSeller.isPending} onClick={() => saveSeller.mutate(s)}>Save billing details</Button>
        </>}
      </Drawer>
    </Card>
  );
}
