import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useMyOrg } from '../lib/org';
import { addDays, fmtDate, todayWib } from '../lib/format';
import { adminUsers } from '../lib/queries';
import { BillingSettingsCard, CreateInvoiceDrawer, InvoicesCard, type BillingOrg } from '../components/PlatformBilling';
import { Button, Card, Chip, Drawer, Empty, Field, inputCls, Loading, PageHeader, toast } from '../components/ui';

interface Org { id: string; name: string; plan: 'free' | 'paid'; max_employees: number | null; employees: number; owner_email: string | null; is_founding: boolean; is_active: boolean; created_at: string; deactivated_at: string | null; data_deleted_at: string | null; billing_plan_code: string | null; billing_cycle: string | null; paid_until: string | null; deactivation_reason: 'manual' | 'unpaid' | null; unpaid_invoices: number; is_demo: boolean }
interface Code { code: string; note: string | null; plan: string; max_employees: number | null; max_uses: number; used_count: number; expires_at: string | null; created_at: string }

const RETENTION_DAYS = 90;
/** Date by which a deactivated company's data must be deleted (Privacy policy). */
const deleteBy = (o: Org) => (o.deactivated_at ? addDays(o.deactivated_at.slice(0, 10), RETENTION_DAYS) : null);
const daysLeft = (o: Org) => { const d = deleteBy(o); return d ? Math.round((Date.parse(d) - Date.parse(todayWib())) / 86400000) : null; };
type OrgState = { label: string; tone: 'ok' | 'warn' | 'bad' | 'mute' | 'info'; note?: string };
function orgState(o: Org): OrgState {
  if (o.data_deleted_at) return { label: 'Data deleted', tone: 'mute', note: `Deleted ${fmtDate(o.data_deleted_at.slice(0, 10), { weekday: false })}` };
  if (o.is_active) {
    if (o.paid_until && o.paid_until < todayWib()) return { label: 'Payment overdue', tone: 'warn', note: `Paid until ${fmtDate(o.paid_until, { weekday: false })} · deactivates ${fmtDate(addDays(o.paid_until, 8), { weekday: false })}` };
    return { label: 'Active', tone: 'ok', note: o.paid_until ? `Paid until ${fmtDate(o.paid_until, { weekday: false })}` : undefined };
  }
  if (o.deactivation_reason === 'unpaid') return { label: 'Unpaid', tone: 'bad', note: `Deactivated · delete data by ${fmtDate(deleteBy(o), { weekday: false })}` };
  const left = daysLeft(o) ?? 0;
  if (left < 0) return { label: 'Delete overdue', tone: 'bad', note: `Was due ${fmtDate(deleteBy(o), { weekday: false })}` };
  return { label: 'Deactivated', tone: left <= 14 ? 'warn' : 'mute', note: `Delete data by ${fmtDate(deleteBy(o), { weekday: false })} · ${left} day${left === 1 ? '' : 's'} left` };
}

const codeState = (c: Code) => c.used_count >= c.max_uses ? { label: 'Used', tone: 'mute' as const }
  : c.expires_at && new Date(c.expires_at) <= new Date() ? { label: 'Expired', tone: 'mute' as const } : { label: 'Open', tone: 'ok' as const };

/** Platform owner only: companies on Pegaway, their plans, and invitation codes. */
export default function Platform() {
  const { isSuperAdmin } = useAuth();
  const me = useMyOrg();
  const qc = useQueryClient();
  const allowed = isSuperAdmin && !!me.data?.is_founding;
  const orgs = useQuery({ queryKey: ['platform-orgs'], enabled: allowed, queryFn: async () => must(await supabase.rpc('platform_list_organizations')) as Org[] });
  const codes = useQuery({ queryKey: ['platform-codes'], enabled: allowed, queryFn: async () => must(await supabase.rpc('platform_list_signup_codes')) as Code[] });
  const [newCode, setNewCode] = useState<{ note: string; uses: number; days: number; max: string } | null>(null);
  const [plan, setPlan] = useState<{ org: Org; plan: 'free' | 'paid'; max: string } | null>(null);
  const [purge, setPurge] = useState<{ org: Org; typed: string } | null>(null);
  const [invoiceFor, setInvoiceFor] = useState<BillingOrg | null>(null);
  const [demoFor, setDemoFor] = useState<Org | null>(null);

  const create = useMutation({
    mutationFn: async (f: NonNullable<typeof newCode>) => must(await supabase.rpc('platform_create_signup_code', { p_note: f.note, p_max_uses: f.uses, p_days_valid: f.days, p_plan: f.max === '' ? 'paid' : 'free', p_max_employees: f.max === '' ? null : Number(f.max) })) as string,
    onSuccess: (code) => { navigator.clipboard?.writeText(`${location.origin}/signup?code=${code}`); toast(`Code ${code} created · sign-up link copied`); setNewCode(null); qc.invalidateQueries({ queryKey: ['platform-codes'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const revoke = useMutation({
    mutationFn: async (code: string) => must(await supabase.rpc('platform_revoke_signup_code', { p_code: code })),
    onSuccess: () => { toast('Code closed'); qc.invalidateQueries({ queryKey: ['platform-codes'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const savePlan = useMutation({
    mutationFn: async (p: NonNullable<typeof plan>) => must(await supabase.rpc('platform_set_org_plan', { p_org: p.org.id, p_plan: p.plan, p_max_employees: p.max === '' ? null : Number(p.max) })),
    onSuccess: () => { toast('Plan updated'); setPlan(null); qc.invalidateQueries({ queryKey: ['platform-orgs'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  const setActive = useMutation({
    mutationFn: async ({ org, active }: { org: Org; active: boolean }) => must(await supabase.rpc('platform_set_org_active', { p_org: org.id, p_active: active })),
    onSuccess: (_d, v) => { toast(v.active ? 'Company reactivated' : `Company deactivated · delete its data within ${RETENTION_DAYS} days`); qc.invalidateQueries({ queryKey: ['platform-orgs'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const doPurge = useMutation({
    mutationFn: async (p: NonNullable<typeof purge>) => adminUsers({ action: 'purge_org', org_id: p.org.id, confirm_name: p.typed }) as Promise<{ ok: true; members?: number; files?: number }>,
    onSuccess: (r) => { toast(`Deleted ${r.members ?? 0} account(s) and ${r.files ?? 0} file(s)`); setPurge(null); qc.invalidateQueries({ queryKey: ['platform-orgs'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  const seedDemo = useMutation({
    mutationFn: async (o: Org) => must(await supabase.rpc('platform_seed_demo', { p_org: o.id, p_days: 28 })) as { employees: number; clock_ins: number; failed: number; leave: number; last_error: string | null },
    onSuccess: (r) => {
      toast(r.failed ? `Demo data added with ${r.failed} skipped day(s): ${r.last_error ?? ''}` : `Demo data added: ${r.employees} employees, ${r.clock_ins} attendance days, ${r.leave} leave days`, r.failed ? 'bad' : undefined);
      setDemoFor(null); qc.invalidateQueries({ queryKey: ['platform-orgs'] });
    },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  if (me.isLoading) return <Loading />;
  if (!allowed) return <Card><Empty title="Only the Pegaway platform owner can open this page" /></Card>;

  const overdue = (orgs.data ?? []).filter((o) => !o.is_active && !o.data_deleted_at && (daysLeft(o) ?? 1) < 0);
  const dueSoon = (orgs.data ?? []).filter((o) => !o.is_active && !o.data_deleted_at && (daysLeft(o) ?? 99) >= 0 && (daysLeft(o) ?? 99) <= 14);
  const copyLink = (code: string) => { navigator.clipboard?.writeText(`${location.origin}/signup?code=${code}`); toast('Sign-up link copied'); };

  return (
    <>
      <PageHeader title="Platform" sub="Companies, plans, invoices and invitation codes" actions={<Button variant="primary" onClick={() => setNewCode({ note: '', uses: 1, days: 30, max: '1' })}>New invitation code</Button>} />

      {(overdue.length > 0 || dueSoon.length > 0) && (
        <div role="alert" className={`rounded-2xl border px-4 py-3 text-sm ${overdue.length ? 'border-bad/30 bg-bad-bg text-bad' : 'border-warn/40 bg-warn-bg text-warn-strong'}`}>
          {overdue.length > 0
            ? <><b>{overdue.map((o) => o.name).join(', ')}</b>: the {RETENTION_DAYS}-day deadline in the Privacy policy has passed. Delete their data now.</>
            : <><b>{dueSoon.map((o) => o.name).join(', ')}</b>: data must be deleted within 14 days.</>}
        </div>
      )}
      <Card className="overflow-hidden">
        <div className="px-4 pt-4 pb-3"><h2 className="m-0 text-base font-bold">Companies</h2><p className="mt-0.5 mb-0 text-xs text-subtle">Employees = active accounts, not counting the owner.</p></div>
        {orgs.isLoading ? <Loading /> : (
          <table className="t">
            <thead><tr><th scope="col" style={{ width: '24%' }}>Company</th><th scope="col" style={{ width: '20%' }}>Owner</th><th scope="col" style={{ width: '14%' }}>Plan</th><th scope="col" className="text-center" style={{ width: '10%' }}>Employees</th><th scope="col" style={{ width: '16%' }}>Status</th><th scope="col" style={{ width: '16%' }}><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {(orgs.data ?? []).map((o) => (
                <tr key={o.id}>
                  <th scope="row"><div className="font-semibold">{o.name}{o.is_demo && <span className="ml-2 align-middle"><Chip tone="info">Demo</Chip></span>}</div><div className="text-xs text-subtle">Joined {fmtDate(o.created_at.slice(0, 10), { weekday: false })}{o.is_founding ? ' · founding' : ''}</div></th>
                  <td className="text-muted">{o.owner_email ?? '—'}</td>
                  <td><Chip tone={o.plan === 'paid' ? 'info' : 'mute'}>{o.billing_plan_code ? o.billing_plan_code[0].toUpperCase() + o.billing_plan_code.slice(1) : o.plan === 'paid' ? 'Paid' : 'Free'}</Chip> <span className="text-xs text-subtle">{o.max_employees == null ? 'unlimited' : `max ${o.max_employees}`}{o.billing_cycle ? ` · ${o.billing_cycle}` : ''}</span>{o.unpaid_invoices > 0 && <div className="text-[11px] text-warn-strong">{o.unpaid_invoices} unpaid invoice{o.unpaid_invoices === 1 ? '' : 's'}</div>}</td>
                  <td className="num text-center font-semibold">{o.employees}{o.max_employees != null ? <span className="text-subtle"> / {o.max_employees}</span> : ''}</td>
                  <td>{(() => { const st = orgState(o); return <><Chip tone={st.tone}>{st.label}</Chip>{st.note && <div className="mt-1 text-[11px] text-subtle">{st.note}</div>}</>; })()}</td>
                  <td className="text-right">{!o.is_founding && !o.data_deleted_at && (o.is_active
                    ? <>{!o.is_demo && <Button size="sm" variant="ghost" onClick={() => setInvoiceFor(o)}>Invoice</Button>}
                        {!o.is_demo && o.owner_email && <Button size="sm" variant="ghost" onClick={() => setDemoFor(o)}>Demo data</Button>}
                        <Button size="sm" variant="ghost" onClick={() => setPlan({ org: o, plan: o.plan, max: o.max_employees == null ? '' : String(o.max_employees) })}>Plan</Button>
                        <Button size="sm" variant="ghost" className="text-bad" disabled={setActive.isPending} onClick={() => confirm(`Deactivate ${o.name}? Its owner, admins and employees lose access immediately. You then have ${RETENTION_DAYS} days to delete its data.`) && setActive.mutate({ org: o, active: false })}>Deactivate</Button></>
                    : <>{o.deactivation_reason === 'unpaid' && <Button size="sm" variant="ghost" onClick={() => setInvoiceFor(o)}>Invoice</Button>}
                        <Button size="sm" variant="ghost" disabled={setActive.isPending} onClick={() => setActive.mutate({ org: o, active: true })}>Reactivate</Button>
                        <Button size="sm" variant="danger" onClick={() => setPurge({ org: o, typed: '' })}>Delete data</Button></>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <InvoicesCard orgNames={Object.fromEntries((orgs.data ?? []).map((o) => [o.id, o.name]))} />
      <BillingSettingsCard />
      <CreateInvoiceDrawer org={invoiceFor} onClose={() => setInvoiceFor(null)} />

      <Card className="overflow-hidden">
        <div className="px-4 pt-4 pb-3"><h2 className="m-0 text-base font-bold">Invitation codes</h2><p className="mt-0.5 mb-0 text-xs text-subtle">Send the sign-up link to a prospective client. Each use creates a new company.</p></div>
        {codes.isLoading ? <Loading /> : (codes.data ?? []).length === 0 ? <Empty title="No invitation codes yet" /> : (
          <table className="t">
            <thead><tr><th scope="col" style={{ width: '20%' }}>Code</th><th scope="col" style={{ width: '26%' }}>For</th><th scope="col" style={{ width: '16%' }}>Gives</th><th scope="col" className="text-center" style={{ width: '10%' }}>Used</th><th scope="col" style={{ width: '12%' }}>Status</th><th scope="col" style={{ width: '16%' }}><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {codes.data!.map((c) => {
                const st = codeState(c);
                return (
                  <tr key={c.code}>
                    <th scope="row" className="num font-bold">{c.code}</th>
                    <td className="text-muted">{c.note ?? '—'}<div className="text-xs text-subtle">{c.expires_at ? `Until ${fmtDate(c.expires_at.slice(0, 10), { weekday: false })}` : 'No end date'}</div></td>
                    <td className="text-xs">{c.max_employees == null ? 'Unlimited' : `Max ${c.max_employees} employee${c.max_employees === 1 ? '' : 's'}`}</td>
                    <td className="num text-center">{c.used_count} / {c.max_uses}</td>
                    <td><Chip tone={st.tone}>{st.label}</Chip></td>
                    <td className="text-right">{st.label === 'Open' && <><Button size="sm" variant="ghost" onClick={() => copyLink(c.code)}>Copy link</Button><Button size="sm" variant="ghost" className="text-bad" onClick={() => confirm(`Close code ${c.code}?`) && revoke.mutate(c.code)}>Close</Button></>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Drawer open={newCode != null} onClose={() => setNewCode(null)} title="New invitation code">
        {newCode && <>
          <Field label="For (note)"><input value={newCode.note} placeholder="e.g. Toko Maju Jaya — demo" onChange={(e) => setNewCode({ ...newCode, note: e.target.value })} className={inputCls} /></Field>
          <Field label="Employee limit for the new company"><select value={newCode.max} onChange={(e) => setNewCode({ ...newCode, max: e.target.value })} className={inputCls}><option value="1">1 employee (free demo)</option><option value="5">5 employees</option><option value="20">20 employees</option><option value="">Unlimited (paid)</option></select></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Can be used"><select value={newCode.uses} onChange={(e) => setNewCode({ ...newCode, uses: Number(e.target.value) })} className={inputCls}>{[1, 3, 5, 10].map((n) => <option key={n} value={n}>{n}×</option>)}</select></Field>
            <Field label="Valid for"><select value={newCode.days} onChange={(e) => setNewCode({ ...newCode, days: Number(e.target.value) })} className={inputCls}>{[7, 14, 30, 90].map((n) => <option key={n} value={n}>{n} days</option>)}</select></Field>
          </div>
          <Button variant="primary" disabled={create.isPending} onClick={() => create.mutate(newCode)}>Create code &amp; copy link</Button>
        </>}
      </Drawer>

      <Drawer open={demoFor != null} onClose={() => !seedDemo.isPending && setDemoFor(null)} title={demoFor ? `Demo data · ${demoFor.name}` : ''}>
        {demoFor && <>
          <p className="m-0 text-sm leading-relaxed text-muted">Turns <b className="text-ink">{demoFor.name}</b> into a demo company for presentations:</p>
          <ul className="m-0 list-disc pl-5 text-sm leading-relaxed text-muted">
            <li>7 sample employees (they cannot sign in) on a 08:00–17:00 Mon–Sat schedule at the company's first work location</li>
            <li>The last 28 days of attendance with some late arrivals, absences, a forgotten Clock Out and two leave days, created through the real attendance rules</li>
            <li>No employee limit and never billed</li>
          </ul>
          <p className="m-0 text-xs text-subtle">Sign in as <b>{demoFor.owner_email}</b> to present it. Sample selfies show as “Photo removed”. This can be done once per company; to start over, deactivate and delete the company and create a new one.</p>
          <Button variant="primary" disabled={seedDemo.isPending} onClick={() => seedDemo.mutate(demoFor)}>{seedDemo.isPending ? 'Adding demo data…' : 'Add demo data'}</Button>
        </>}
      </Drawer>

      <Drawer open={purge != null} onClose={() => !doPurge.isPending && setPurge(null)} title={purge ? `Delete data · ${purge.org.name}` : ''}>
        {purge && <>
          <p className="m-0 text-sm leading-relaxed text-muted">This permanently deletes every account, attendance record, selfie, location, leave request, reimbursement and setting of <b className="text-ink">{purge.org.name}</b>. It cannot be undone. Only the company name and the deletion date are kept as a record.</p>
          <p className="m-0 text-sm text-muted">If the company asked for an export, send it before deleting.</p>
          <Field label={`Type "${purge.org.name}" to confirm`}><input value={purge.typed} onChange={(e) => setPurge({ ...purge, typed: e.target.value })} className={inputCls} autoComplete="off" /></Field>
          <Button variant="danger" disabled={purge.typed.trim() !== purge.org.name || doPurge.isPending} onClick={() => doPurge.mutate(purge)}>{doPurge.isPending ? 'Deleting…' : 'Delete permanently'}</Button>
        </>}
      </Drawer>

      <Drawer open={plan != null} onClose={() => setPlan(null)} title={plan ? `Plan · ${plan.org.name}` : ''}>
        {plan && <>
          <Field label="Plan"><select value={plan.plan} onChange={(e) => setPlan({ ...plan, plan: e.target.value as 'free' | 'paid' })} className={inputCls}><option value="free">Free</option><option value="paid">Paid</option></select></Field>
          <Field label="Employee limit (empty = unlimited)"><input type="number" min={0} value={plan.max} onChange={(e) => setPlan({ ...plan, max: e.target.value })} className={inputCls} /></Field>
          <p className="m-0 text-xs text-subtle">Lowering the limit never deactivates anyone; it only blocks new or re-activated accounts.</p>
          <Button variant="primary" disabled={savePlan.isPending} onClick={() => savePlan.mutate(plan)}>Save plan</Button>
        </>}
      </Drawer>
    </>
  );
}
