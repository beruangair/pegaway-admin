import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useEmployees } from '../lib/queries';
import { csvDownload, fmtDateTime } from '../lib/format';
import { Button, Card, Chip, Drawer, EmpCell, Empty, ErrorBox, Field, inputCls, Loading, PageHeader, Stat, Tabs, toast } from '../components/ui';

interface Log { id: string; created_at: string; kind: string; attempted_event_type: string | null; latitude: number | null; longitude: number | null; details: Record<string, unknown> | null; profiles: { full_name: string | null; employee_code: string | null } | null }
interface Ex { employee_id: string; allow_mock_location: boolean; note: string | null; updated_at: string; profiles: { full_name: string | null; employee_code: string | null } | null }
type Tab = 'all' | 'mock_location' | 'liveness_failed';
const EV: Record<string, string> = { clock_in: 'Clock In', break: 'Break', after_break: 'After Break', clock_out: 'Clock Out', overtime_in: 'Overtime In', overtime_out: 'Overtime Out', manual_clock_in: 'Manual Clock In', out_of_geofence: 'Outside location', client_visit: 'Client visit' };

export default function Security() {
  const { isSuperAdmin } = useAuth();
  const qc = useQueryClient();
  const emps = useEmployees();
  const [tab, setTab] = useState<Tab>('all');
  const [add, setAdd] = useState<string | null>(null);
  const [detail, setDetail] = useState<Log | null>(null);
  const since = useMemo(() => new Date(Date.now() - 30 * 86400_000).toISOString(), []);

  const logs = useQuery({
    queryKey: ['sec-logs', tab],
    queryFn: async () => {
      let qb = supabase.from('attendance_security_logs').select('id, created_at, kind, attempted_event_type, latitude, longitude, details, profiles:employee_id(full_name, employee_code)').order('created_at', { ascending: false }).limit(300);
      if (tab !== 'all') qb = qb.eq('kind', tab);
      return must(await qb) as unknown as Log[];
    },
  });
  const stats = useQuery({
    queryKey: ['sec-stats'],
    queryFn: async () => must(await supabase.from('attendance_security_logs').select('kind, details').gte('created_at', since)) as { kind: string; details: { exempt?: boolean } | null }[],
  });
  const ex = useQuery({ queryKey: ['exemptions'], queryFn: async () => must(await supabase.from('employee_security_exemptions').select('employee_id, allow_mock_location, note, updated_at, profiles!employee_security_exemptions_employee_id_fkey(full_name, employee_code)').eq('allow_mock_location', true)) as unknown as Ex[] });

  const setEx = useMutation({
    mutationFn: async ({ id, on }: { id: string; on: boolean }) => must(await supabase.from('employee_security_exemptions').upsert({ employee_id: id, allow_mock_location: on, note: on ? 'Set from CMS' : null }, { onConflict: 'employee_id' })),
    onSuccess: () => { toast('Saved'); setAdd(null); qc.invalidateQueries({ queryKey: ['exemptions'] }); qc.invalidateQueries({ queryKey: ['emp-exempt'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  const st = stats.data ?? [];
  const blocked = st.filter((s) => s.kind === 'mock_location' && !s.details?.exempt).length;
  const exemptUse = st.filter((s) => s.kind === 'mock_location' && s.details?.exempt).length;
  const liveness = st.filter((s) => s.kind === 'liveness_failed').length;
  const owner = (emps.data ?? []).find((e) => e.role === 'super_admin');
  const candidates = (emps.data ?? []).filter((e) => e.is_active && e.role !== 'super_admin' && !ex.data?.some((x) => x.employee_id === e.id));
  const rows = logs.data ?? [];
  const exportCsv = () => csvDownload('security-log.csv', [['When', 'Employee', 'Kind', 'Action', 'Exempt', 'Latitude', 'Longitude'], ...rows.map((l) => [l.created_at, l.profiles?.full_name, l.kind, l.attempted_event_type, l.details?.exempt ? 'yes' : '', l.latitude, l.longitude])]);

  return (
    <>
      <PageHeader title="Security" sub="Blocked or suspicious attendance attempts sent by the app" actions={<Button onClick={exportCsv} disabled={!rows.length}>Export CSV</Button>} />
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Mock location blocked" value={blocked} note="last 30 days" tone="bad" />
        <Stat label="Used by exempt accounts" value={exemptUse} note="recorded, not blocked" tone="info" />
        <Stat label="Liveness failed" value={liveness} note="when liveness is turned on" tone="warn" />
      </section>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 pt-4 pb-3"><h2 className="m-0 text-base font-bold">Activity log</h2>
          <Tabs<Tab> value={tab} onChange={setTab} items={[{ value: 'all', label: 'All' }, { value: 'mock_location', label: 'Mock location' }, { value: 'liveness_failed', label: 'Liveness' }]} /></div>
        {logs.isLoading ? <Loading /> : logs.error ? <div className="p-4"><ErrorBox error={friendlyError(logs.error)} /></div> : rows.length === 0 ? <Empty title="No security events" text="Nothing suspicious has been reported by the app." /> : (
          <div className="overflow-x-auto">
            <table className="t min-w-[820px]">
              <thead><tr><th scope="col" style={{ width: '17%' }}>When</th><th scope="col" style={{ width: '22%' }}>Employee</th><th scope="col" style={{ width: '16%' }}>Kind</th><th scope="col" style={{ width: '15%' }}>Action</th><th scope="col" style={{ width: '18%' }}>Result</th><th scope="col" style={{ width: '12%' }}><span className="sr-only">Details</span></th></tr></thead>
              <tbody>
                {rows.map((l) => {
                  const exempt = !!l.details?.exempt;
                  return (
                    <tr key={l.id} className="clickable" onClick={() => setDetail(l)}>
                      <td className="num">{fmtDateTime(l.created_at)}</td>
                      <th scope="row"><EmpCell name={l.profiles?.full_name} code={l.profiles?.employee_code} /></th>
                      <td>{l.kind === 'mock_location' ? 'Mock location' : l.kind === 'liveness_failed' ? 'Liveness failed' : l.kind.replace(/_/g, ' ')}</td>
                      <td>{EV[l.attempted_event_type ?? ''] ?? l.attempted_event_type ?? '—'}</td>
                      <td>{l.kind === 'mock_location' ? <Chip tone={exempt ? 'info' : 'bad'}>{exempt ? 'Allowed (exempt)' : 'Blocked'}</Chip> : <Chip tone="warn">Review</Chip>}</td>
                      <td><span className="font-bold text-primary">Details</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 pt-4 pb-3">
          <div><h2 className="m-0 text-base font-bold">Mock location exemptions</h2><p className="mt-0.5 mb-0 text-xs text-subtle">Only the owner account can add or remove accounts here.</p></div>
          {isSuperAdmin && <Button variant="primary" onClick={() => setAdd('')}>Add account</Button>}
        </div>
        <table className="t">
          <thead><tr><th scope="col" style={{ width: '34%' }}>Account</th><th scope="col" style={{ width: '22%' }}>Mock location</th><th scope="col" style={{ width: '28%' }}>Changed</th><th scope="col" style={{ width: '16%' }}><span className="sr-only">Remove</span></th></tr></thead>
          <tbody>
            {owner && <tr><th scope="row"><EmpCell name={owner.full_name} code="Owner account" /></th><td><Chip tone="info">Always allowed</Chip></td><td>—</td><td><br /></td></tr>}
            {(ex.data ?? []).map((x) => (
              <tr key={x.employee_id}><th scope="row"><EmpCell name={x.profiles?.full_name} code={x.profiles?.employee_code} /></th><td><Chip tone="info">Allowed</Chip></td><td>{fmtDateTime(x.updated_at)}</td>
                <td>{isSuperAdmin && <Button size="sm" variant="ghost" className="text-bad" onClick={() => setEx.mutate({ id: x.employee_id, on: false })}>Remove</Button>}</td></tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Drawer open={add != null} onClose={() => setAdd(null)} title="Allow mock location">
        <p className="m-0 text-[13px] text-muted">This account won't be blocked when a fake GPS app is on. Attempts are still logged here.</p>
        <Field label="Account"><select value={add ?? ''} onChange={(e) => setAdd(e.target.value)} className={inputCls}><option value="">Choose…</option>{candidates.map((c) => <option key={c.id} value={c.id}>{c.full_name} {c.employee_code ? `· ${c.employee_code}` : ''}</option>)}</select></Field>
        <Button variant="primary" disabled={!add || setEx.isPending} onClick={() => add && setEx.mutate({ id: add, on: true })}>Allow</Button>
      </Drawer>
      <Drawer open={!!detail} onClose={() => setDetail(null)} title="Security event">
        {detail && (
          <>
            <div className="text-sm"><b>{detail.profiles?.full_name}</b> · {fmtDateTime(detail.created_at)}</div>
            {detail.latitude != null && <a href={`https://www.google.com/maps?q=${detail.latitude},${detail.longitude}`} target="_blank" rel="noreferrer" className="text-sm font-bold">Reported position {detail.latitude?.toFixed(5)}, {detail.longitude?.toFixed(5)}</a>}
            <pre className="m-0 overflow-x-auto rounded-xl bg-page p-3 text-xs leading-relaxed">{JSON.stringify(detail.details ?? {}, null, 2)}</pre>
            <p className="m-0 text-xs text-subtle">The reported position comes from the phone and may itself be fake.</p>
          </>
        )}
      </Drawer>
    </>
  );
}
