import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { adminUsers, roleLabel, useEmployees } from '../lib/queries';
import { isFull, planLabel, useMyOrg } from '../lib/org';
import { APP_URL } from '../components/GettingStarted';
import { csvDownload, fmtDateTime, todayWib } from '../lib/format';
import { Button, Card, Chip, Drawer, EmpCell, Empty, ErrorBox, Field, inputCls, Loading, PageHeader, SearchInput, Select, toast } from '../components/ui';
import { scheduleSummary, useAssignments, useWorkSchedules } from '../lib/schedules';

interface NewEmp { full_name: string; email: string; employee_code: string; phone: string; password: string; start: string; location: string; leave: number; schedule: string }

function nextMonday() {
  const d = new Date(todayWib() + 'T12:00:00Z');
  const add = ((8 - d.getUTCDay()) % 7) || 7;
  d.setUTCDate(d.getUTCDate() + add);
  return d.toISOString().slice(0, 10);
}
function genPassword() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint32Array(10)), (n) => a[n % a.length]).join('');
}

export default function Employees() {
  const org = useMyOrg();
  const nav = useNavigate();
  const qc = useQueryClient();
  const emps = useEmployees();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('all');
  const [status, setStatus] = useState('active');
  const [form, setForm] = useState<NewEmp | null>(null);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);

  const schedules = useWorkSchedules();
  const assignments = useAssignments();
  const activeSchedules = (schedules.data ?? []).filter((x) => x.is_active);
  const scheduleName = (employeeId: string) => schedules.data?.find((x) => x.id === assignments.data?.get(employeeId)?.schedule_version_id)?.name;
  const defaultSchedule = () => (activeSchedules.find((x) => x.policy_type === 'split') ?? activeSchedules[0])?.id ?? '';

  const locs = useQuery({ queryKey: ['locations-active'], queryFn: async () => must(await supabase.from('work_locations').select('id, name').eq('is_active', true).order('name')) as { id: string; name: string }[] });

  const rows = useMemo(() => (emps.data ?? []).filter((e) => {
    if (status === 'active' && !e.is_active) return false;
    if (status === 'inactive' && e.is_active) return false;
    if (role === 'admin' && roleLabel(e.role) === 'Employee') return false;
    if (role === 'employee' && roleLabel(e.role) !== 'Employee') return false;
    return !q || `${e.full_name} ${e.email} ${e.employee_code}`.toLowerCase().includes(q.toLowerCase());
  }), [emps.data, q, role, status]);

  const create = useMutation({
    mutationFn: async (f: NewEmp) => {
      const res = await adminUsers({ action: 'create', full_name: f.full_name, email: f.email, employee_code: f.employee_code, phone: f.phone, password: f.password });
      const id = res.user_id!;
      const warnings: string[] = res.warning ? [res.warning] : [];
      const sch = f.schedule
        ? await supabase.rpc('admin_set_employee_schedule_v2', { p_employee_id: id, p_schedule_version_id: f.schedule, p_effective_from: f.start })
        : await supabase.rpc('admin_set_employee_schedule', { p_employee_id: id, p_effective_from: f.start });
      if (sch.error) warnings.push('Schedule not set: ' + friendlyError(sch.error));
      if (f.location) {
        const l = await supabase.from('employee_work_locations').insert({ employee_id: id, work_location_id: f.location, is_primary: true });
        if (l.error) warnings.push('Location not assigned: ' + friendlyError(l.error));
      }
      const y = Number(f.start.slice(0, 4));
      const b = await supabase.from('leave_balances').upsert({ employee_id: id, year: y, leave_type_code: 'annual', entitled_days: f.leave }, { onConflict: 'employee_id,year,leave_type_code' });
      if (b.error) warnings.push('Leave balance not set: ' + friendlyError(b.error));
      return { id, warnings, email: f.email, password: f.password };
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['employees'] });
      qc.invalidateQueries({ queryKey: ['my-org'] });
      qc.invalidateQueries({ queryKey: ['schedule-assignments'] });
      setForm(null);
      setCreated({ email: r.email, password: r.password });
      if (r.warnings.length) toast(r.warnings.join(' · '), 'bad'); else toast('Account created');
    },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  const exportCsv = () => csvDownload('employees.csv', [
    ['Name', 'ID', 'Email', 'Phone', 'Role', 'Active', 'Primary location', 'Schedule', 'Schedule from', 'Last activity'],
    ...rows.map((e) => [e.full_name, e.employee_code, e.email, e.phone, roleLabel(e.role), e.is_active ? 'yes' : 'no', e.primary_location, scheduleName(e.id) ?? '', e.schedule_from, e.last_activity_at]),
  ]);
  const active = (emps.data ?? []).filter((e) => e.is_active).length;
  const valid = form && form.full_name.trim() && /\S+@\S+\.\S+/.test(form.email) && form.password.length >= 8 && form.start;

  return (
    <>
      <PageHeader title="Employees" sub={`${active} active · ${(emps.data?.length ?? 0) - active} inactive · accounts sign in to the app with email and password`}
        actions={<><Button onClick={exportCsv} disabled={!rows.length}>Export CSV</Button><Button variant="primary" disabled={isFull(org.data)} title={isFull(org.data) ? 'Employee limit of your plan reached' : undefined} onClick={() => setForm({ full_name: '', email: '', employee_code: '', phone: '', password: genPassword(), start: nextMonday(), location: '', leave: 12, schedule: defaultSchedule() })}>Add employee</Button></>} />
      {org.data && org.data.max_employees != null && (
        <div role={isFull(org.data) ? 'alert' : undefined} className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${isFull(org.data) ? 'border-warn/40 bg-warn-bg text-warn-strong' : 'border-line bg-white text-muted'}`}>
          <span><b className="text-ink">{org.data.employees} of {org.data.max_employees}</b> employee account{org.data.max_employees === 1 ? '' : 's'} used · {planLabel(org.data)} (the owner is not counted)</span>
          {isFull(org.data) && <span className="text-xs">Deactivate an employee or contact Pegaway to upgrade.</span>}
        </div>
      )}
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <Select label="Role" value={role} onChange={setRole} options={[{ value: 'all', label: 'All roles' }, { value: 'employee', label: 'Employee' }, { value: 'admin', label: 'Admin' }]} />
        <Select label="Status" value={status} onChange={setStatus} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'all', label: 'All' }]} />
        <div className="flex-1" />
        <SearchInput value={q} onChange={setQ} placeholder="Search name, ID or email" />
      </Card>
      <Card className="overflow-hidden">
        {emps.isLoading ? <Loading /> : emps.error ? <div className="p-4"><ErrorBox error={friendlyError(emps.error)} onRetry={() => emps.refetch()} /></div> : rows.length === 0 ? <Empty title="No employees match" /> : (
          <div className="overflow-x-auto">
            <table className="t min-w-[900px]">
              <thead><tr><th scope="col" style={{ width: '20%' }}>Employee</th><th scope="col" style={{ width: '21%' }}>Email</th><th scope="col" style={{ width: '9%' }}>Role</th><th scope="col" style={{ width: '13%' }}>Schedule</th><th scope="col" style={{ width: '16%' }}>Work locations</th><th scope="col" style={{ width: '8%' }}>Status</th><th scope="col" style={{ width: '13%' }}>Last activity</th></tr></thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id} className="clickable" onClick={() => nav(`/employees/${e.id}`)}>
                    <th scope="row"><EmpCell name={e.full_name} code={e.employee_code} /></th>
                    <td className="break-all">{e.email}</td>
                    <td><Chip tone={roleLabel(e.role) === 'Employee' ? 'mute' : 'info'}>{roleLabel(e.role)}</Chip></td>
                    <td>{e.has_schedule ? (scheduleName(e.id) ?? 'Scheduled') : <Chip tone="warn">No schedule</Chip>}</td>
                    <td>{e.primary_location ? <>{e.primary_location}{e.location_count > 1 && <span className="text-xs text-subtle"> +{e.location_count - 1}</span>}</> : <Chip tone="warn">No location</Chip>}</td>
                    <td><Chip tone={e.is_active ? 'ok' : 'mute'}>{e.is_active ? 'Active' : 'Inactive'}</Chip></td>
                    <td className="text-muted">{e.last_activity_at ? fmtDateTime(e.last_activity_at) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Drawer open={!!form} onClose={() => setForm(null)} title="Add employee">
        {form && (
          <>
            <p className="m-0 text-[13px] text-muted">Creates an app account with a temporary password. Share it with the employee; they can change it in the app (Account › Change password).</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Full name"><input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className={inputCls} /></Field>
              <Field label="Email"><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} /></Field>
              <Field label="Employee ID"><input value={form.employee_code} onChange={(e) => setForm({ ...form, employee_code: e.target.value })} placeholder="EMP-025" className={inputCls} /></Field>
              <Field label="Phone"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} /></Field>
              <Field label="Temporary password"><input value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={`${inputCls} font-mono`} /></Field>
              <Field label="First workday"><input type="date" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} className={inputCls} /></Field>
              <Field label="Primary location"><select value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className={inputCls}><option value="">Add later on their page</option>{(locs.data ?? []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
              <Field label="Work schedule"><select value={form.schedule} onChange={(e) => setForm({ ...form, schedule: e.target.value })} className={inputCls}>{activeSchedules.map((x) => <option key={x.id} value={x.id}>{x.name} · {scheduleSummary(x)}</option>)}</select></Field>
              <Field label="Annual leave (days)"><input type="number" min={0} max={60} step={0.5} value={form.leave} onChange={(e) => setForm({ ...form, leave: Number(e.target.value) })} className={inputCls} /></Field>
            </div>
            <p className="m-0 text-xs text-subtle">New accounts are employees on the work schedule chosen above, starting on the first workday. They can only clock in at their registered locations: pick one here or add their home on their page.</p>
            <Button variant="primary" disabled={!valid || create.isPending} onClick={() => form && create.mutate(form)}>{create.isPending ? 'Creating…' : 'Create account'}</Button>
          </>
        )}
      </Drawer>
      <Drawer open={!!created} onClose={() => setCreated(null)} title="Account created">
        {created && (
          <>
            <p className="m-0 text-sm">Send these sign-in details to the employee. The password is shown only once.</p>
            <div className="rounded-xl bg-page p-4 font-mono text-sm leading-7">App: Pegaway (Google Play)<br />Email: {created.email}<br />Password: {created.password}</div>
            <Button onClick={() => { navigator.clipboard.writeText(`Pegaway app sign-in\nDownload: ${APP_URL}\nEmail: ${created.email}\nPassword: ${created.password}`); toast('Copied'); }}>Copy details with app link</Button>
          </>
        )}
      </Drawer>
    </>
  );
}
