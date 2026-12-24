import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useMyOrg } from '../lib/org';
import { fmtDate } from '../lib/format';
import { Button, Card, Chip, Drawer, Empty, Field, inputCls, Loading, PageHeader, toast } from '../components/ui';

interface Org { id: string; name: string; plan: 'free' | 'paid'; max_employees: number | null; employees: number; owner_email: string | null; is_founding: boolean; is_active: boolean; created_at: string }
interface Code { code: string; note: string | null; plan: string; max_employees: number | null; max_uses: number; used_count: number; expires_at: string | null; created_at: string }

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

  if (me.isLoading) return <Loading />;
  if (!allowed) return <Card><Empty title="Only the Pegaway platform owner can open this page" /></Card>;

  const copyLink = (code: string) => { navigator.clipboard?.writeText(`${location.origin}/signup?code=${code}`); toast('Sign-up link copied'); };

  return (
    <>
      <PageHeader title="Platform" sub="Companies using Pegaway, their plans and invitation codes" actions={<Button variant="primary" onClick={() => setNewCode({ note: '', uses: 1, days: 30, max: '1' })}>New invitation code</Button>} />

      <Card className="overflow-hidden">
        <div className="px-4 pt-4 pb-3"><h2 className="m-0 text-base font-bold">Companies</h2><p className="mt-0.5 mb-0 text-xs text-subtle">Employees = active accounts, not counting the owner.</p></div>
        {orgs.isLoading ? <Loading /> : (
          <table className="t">
            <thead><tr><th scope="col" style={{ width: '30%' }}>Company</th><th scope="col" style={{ width: '24%' }}>Owner</th><th scope="col" style={{ width: '20%' }}>Plan</th><th scope="col" className="text-center" style={{ width: '12%' }}>Employees</th><th scope="col" style={{ width: '14%' }}><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {(orgs.data ?? []).map((o) => (
                <tr key={o.id}>
                  <th scope="row"><div className="font-semibold">{o.name}</div><div className="text-xs text-subtle">Joined {fmtDate(o.created_at.slice(0, 10), { weekday: false })}{o.is_founding ? ' · founding' : ''}</div></th>
                  <td className="text-muted">{o.owner_email ?? '—'}</td>
                  <td><Chip tone={o.plan === 'paid' ? 'info' : 'mute'}>{o.plan === 'paid' ? 'Paid' : 'Free'}</Chip> <span className="text-xs text-subtle">{o.max_employees == null ? 'unlimited' : `max ${o.max_employees}`}</span></td>
                  <td className="num text-center font-semibold">{o.employees}{o.max_employees != null ? <span className="text-subtle"> / {o.max_employees}</span> : ''}</td>
                  <td className="text-right">{!o.is_founding && <Button size="sm" variant="ghost" onClick={() => setPlan({ org: o, plan: o.plan, max: o.max_employees == null ? '' : String(o.max_employees) })}>Change plan</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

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
