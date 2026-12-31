import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { roleLabel, useEmployees } from '../lib/queries';
import { addDays, fmtDate, fmtDateTime, todayWib } from '../lib/format';
import { usePeriod } from '../lib/recap';
import LeaveTypes from '../components/LeaveTypes';
import MyPlanCard from '../components/MyPlanCard';
import OvertimeLimit from '../components/OvertimeLimit';
import TimeZoneSetting from '../components/TimeZoneSetting';
import { Button, Card, Chip, Drawer, EmpCell, Empty, Field, inputCls, Loading, PageHeader, toast } from '../components/ui';

interface Act { at: string; actor_id: string; action: string; subject_employee_id: string | null; subject: string }
const KEYS: { key: string; label: string; placeholder?: string }[] = [
  { key: 'company_name', label: 'Company name' },
  { key: 'support_email', label: 'Support email' },
  { key: 'privacy_url', label: 'Privacy policy URL', placeholder: 'https://…' },
  { key: 'terms_url', label: 'Terms of use URL', placeholder: 'https://…' },
];

export default function Settings() {
  const { canManageAdmins, role } = useAuth();
  const canPayroll = role === 'owner' || role === 'super_admin';
  const period = usePeriod(todayWib());
  const [startDay, setStartDay] = useState<number | null>(null);
  useEffect(() => { if (period.data) setStartDay(period.data.start_day); }, [period.data]);
  const qc = useQueryClient();
  const emps = useEmployees();
  const [vals, setVals] = useState<Record<string, string>>({});
  const [promote, setPromote] = useState<string | null>(null);

  const settings = useQuery({ queryKey: ['app-settings'], queryFn: async () => must(await supabase.from('app_settings').select('key, value')) as { key: string; value: string | null }[] });
  useEffect(() => { if (settings.data) setVals(Object.fromEntries(settings.data.map((s) => [s.key, s.value ?? '']))); }, [settings.data]);
  const activity = useQuery({ queryKey: ['admin-activity'], queryFn: async () => must(await supabase.from('admin_activity').select('*').order('at', { ascending: false }).limit(50)) as Act[] });

  const saveSettings = useMutation({
    mutationFn: async () => must(await supabase.from('app_settings').upsert(KEYS.map((k) => ({ key: k.key, value: (vals[k.key] ?? '').trim() })), { onConflict: 'organization_id,key' })),
    onSuccess: () => { toast('Settings saved'); qc.invalidateQueries({ queryKey: ['app-settings'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const savePeriod = useMutation({
    mutationFn: async (d: number) => must(await supabase.rpc('admin_set_payroll_period_start_day', { p_day: d })),
    onSuccess: () => { toast('Payroll period saved'); qc.invalidateQueries({ queryKey: ['payroll-period'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const setRole = useMutation({
    mutationFn: async ({ id, admin }: { id: string; admin: boolean }) => must(await supabase.rpc(admin ? 'promote_employee_to_admin' : 'demote_admin_to_employee', { p_user_id: id })),
    onSuccess: () => { toast('Role updated'); setPromote(null); qc.invalidateQueries({ queryKey: ['employees'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  const all = emps.data ?? [];
  const admins = all.filter((e) => ['Admin', 'Owner'].includes(roleLabel(e.role)));
  const name = (id: string | null) => all.find((e) => e.id === id)?.full_name ?? '—';
  const urlBad = (k: string) => (k.endsWith('_url') && vals[k] && !/^https:\/\//.test(vals[k]));

  return (
    <>
      <PageHeader title="Settings" sub="Time zone, payroll period, overtime, leave types, admin accounts, company details and the admin activity log" />
      <Card className="p-4">
        <h2 className="m-0 text-base font-bold">Payroll period</h2>
        <p className="mt-0.5 mb-3 text-xs text-subtle">The Payroll recap and Excel export follow this period. Many small businesses close on day 21 or 26.{canPayroll ? '' : ' Only the owner can change it.'}</p>
        {period.isLoading || startDay == null ? <Loading /> : (
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Period starts on day">
              <select value={startDay} disabled={!canPayroll} onChange={(e) => setStartDay(Number(e.target.value))} className={`${inputCls} h-10 w-40`}>
                {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d === 1 ? '1 (calendar month)' : d}</option>)}
              </select>
            </Field>
            <p className="m-0 pb-2.5 text-sm text-muted">{(() => {
              const t = todayWib(); const y = Number(t.slice(0, 4)); const m = Number(t.slice(5, 7)); const day = Number(t.slice(8));
              const st = new Date(Date.UTC(y, m - 1 - (day >= startDay ? 0 : 1), startDay)).toISOString().slice(0, 10);
              const en = addDays(new Date(Date.UTC(Number(st.slice(0, 4)), Number(st.slice(5, 7)), startDay)).toISOString().slice(0, 10), -1);
              return <>Current period: <b className="text-ink">{fmtDate(st, { weekday: false })} – {fmtDate(en, { weekday: false })}</b></>;
            })()}</p>
            {canPayroll && <Button variant="primary" disabled={savePeriod.isPending || startDay === period.data?.start_day} onClick={() => savePeriod.mutate(startDay)}>Save period</Button>}
          </div>
        )}
      </Card>
      <TimeZoneSetting />
      <OvertimeLimit />
      <MyPlanCard />
      <LeaveTypes />
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 pt-4 pb-3">
          <div><h2 className="m-0 text-base font-bold">Admin accounts</h2><p className="mt-0.5 mb-0 text-xs text-subtle">Only the owner can make an employee an admin.</p></div>
          {canManageAdmins && <Button variant="primary" onClick={() => setPromote('')}>Make an employee admin</Button>}
        </div>
        {emps.isLoading ? <Loading /> : (
          <table className="t">
            <thead><tr><th scope="col" style={{ width: '34%' }}>Account</th><th scope="col" style={{ width: '16%' }}>Role</th><th scope="col" style={{ width: '32%' }}>Access</th><th scope="col" style={{ width: '18%' }}><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {admins.map((a) => (
                <tr key={a.id}>
                  <th scope="row"><Link to={`/employees/${a.id}`} className="text-ink"><EmpCell name={a.full_name} code={a.email} /></Link></th>
                  <td><Chip tone="info">{roleLabel(a.role)}</Chip></td>
                  <td className="text-muted">{a.role === 'super_admin' ? 'Platform owner · manages admins · actions not logged' : a.role === 'owner' ? 'Owner · manages admins, payroll period' : 'Approvals, employees, content'}</td>
                  <td>{canManageAdmins && a.role !== 'super_admin' && a.role !== 'owner' && <Button size="sm" variant="ghost" className="text-bad" disabled={setRole.isPending} onClick={() => confirm(`Remove admin access for ${a.full_name}?`) && setRole.mutate({ id: a.id, admin: false })}>Remove admin</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <div className="flex flex-wrap items-start gap-5">
        <Card className="flex min-w-0 flex-[1_1_420px] flex-col gap-3 p-5">
          <h2 className="m-0 text-base font-bold">App &amp; company</h2>
          <p className="m-0 text-xs text-subtle">Your company's details. The company name also appears on Excel exports.</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {KEYS.map((k) => (
              <Field key={k.key} label={k.label}>
                <input value={vals[k.key] ?? ''} placeholder={k.placeholder} onChange={(e) => setVals({ ...vals, [k.key]: e.target.value })} className={`${inputCls} ${urlBad(k.key) ? 'border-bad' : ''}`} />
              </Field>
            ))}
          </div>
          <div className="flex justify-end"><Button variant="primary" disabled={saveSettings.isPending || KEYS.some((k) => urlBad(k.key))} onClick={() => saveSettings.mutate()}>Save</Button></div>
        </Card>
        <Card className="min-w-0 flex-[999_1_520px] overflow-hidden">
          <div className="px-4 pt-4 pb-3"><h2 className="m-0 text-base font-bold">Admin activity</h2><p className="mt-0.5 mb-0 text-xs text-subtle">Approvals and changes made by admins (latest 50).</p></div>
          {activity.isLoading ? <Loading /> : (activity.data ?? []).length === 0 ? <Empty title="No admin activity yet" /> : (
            <div className="overflow-x-auto">
              <table className="t min-w-[560px]">
                <thead><tr><th scope="col" style={{ width: '22%' }}>When</th><th scope="col" style={{ width: '20%' }}>Admin</th><th scope="col" style={{ width: '30%' }}>Action</th><th scope="col" style={{ width: '28%' }}>Subject</th></tr></thead>
                <tbody>
                  {activity.data!.map((a, i) => (
                    <tr key={i}><td className="num">{fmtDateTime(a.at)}</td><th scope="row" className="font-semibold">{name(a.actor_id)}</th><td>{a.action}</td><td>{a.subject_employee_id ? `${name(a.subject_employee_id)} · ` : ''}{a.subject}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Drawer open={promote != null} onClose={() => setPromote(null)} title="Make an employee admin">
        <p className="m-0 text-[13px] text-muted">Admins can sign in to this CMS, approve requests and manage employees. They keep using the app for their own attendance.</p>
        <Field label="Employee"><select value={promote ?? ''} onChange={(e) => setPromote(e.target.value)} className={inputCls}><option value="">Choose…</option>{all.filter((e) => e.is_active && roleLabel(e.role) === 'Employee').map((e) => <option key={e.id} value={e.id}>{e.full_name} {e.employee_code ? `· ${e.employee_code}` : ''}</option>)}</select></Field>
        <Button variant="primary" disabled={!promote || setRole.isPending} onClick={() => promote && setRole.mutate({ id: promote, admin: true })}>Make admin</Button>
      </Drawer>
    </>
  );
}
