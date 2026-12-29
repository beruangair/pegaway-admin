import { useLeaveTypes } from '../lib/leaveTypes';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { csvDownload, fmtDate, fmtDateTime, todayWib } from '../lib/format';
import { Button, Card, Chip, Drawer, EmpCell, Empty, ErrorBox, Field, inputCls, Loading, PageHeader, SearchInput, StorageImage, Tabs, textareaCls, toast } from '../components/ui';

type Tab = 'pending' | 'approved' | 'rejected' | 'all';
interface LeaveReq {
  id: string; employee_id: string; leave_type_code: string; start_date: string; end_date: string; is_half_day: boolean; half_day_shift: number | null; workdays_count: number;
  reason: string; attachment_paths: string[] | null; status: string; decision_reason: string | null; reviewed_at: string | null; created_at: string;
  employee: { full_name: string | null; employee_code: string | null } | null;
}
interface Bal { employee_id: string; year: number; leave_type_code: string; total_days: number; used_days: number; pending_days: number; remaining_days: number }
const TONE: Record<string, 'warn' | 'ok' | 'bad' | 'mute'> = { pending: 'warn', approved: 'ok', rejected: 'bad', cancelled: 'mute' };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function dates(r: LeaveReq) {
  if (r.is_half_day) return `${fmtDate(r.start_date, { year: false })} · ${r.half_day_shift === 2 ? 'Second half' : 'First half'}`;
  return r.start_date === r.end_date ? fmtDate(r.start_date, { year: false }) : `${fmtDate(r.start_date, { year: false, weekday: false })} – ${fmtDate(r.end_date, { year: false, weekday: false })}`;
}

export default function Leave() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const year = Number(todayWib().slice(0, 4));
  const [tab, setTab] = useState<Tab>('pending');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<LeaveReq | null>(null);
  const [reason, setReason] = useState('');
  const [adjust, setAdjust] = useState<{ id: string; name: string; entitled: number } | null>(null);
  const [bulk, setBulk] = useState<number | null>(null);
  const leaveTypes = useLeaveTypes();
  const TYPE: Record<string, string> = Object.fromEntries((leaveTypes.data ?? []).map((t) => [t.code, t.name]));

  const reqs = useQuery({
    queryKey: ['leave', tab],
    queryFn: async () => {
      let qb = supabase.from('leave_requests').select('id, employee_id, leave_type_code, start_date, end_date, is_half_day, half_day_shift, workdays_count, reason, attachment_paths, status, decision_reason, reviewed_at, created_at, employee:profiles!leave_requests_employee_id_fkey(full_name, employee_code)')
        .order('start_date', { ascending: tab === 'pending' }).limit(300);
      if (tab !== 'all') qb = qb.eq('status', tab);
      return must(await qb) as unknown as LeaveReq[];
    },
  });
  const people = useQuery({
    queryKey: ['people-active'],
    queryFn: async () => must(await supabase.from('profiles').select('id, full_name, employee_code').eq('is_active', true).order('full_name')) as { id: string; full_name: string | null; employee_code: string | null }[],
  });
  const bal = useQuery({
    queryKey: ['leave-balance', year],
    queryFn: async () => must(await supabase.from('leave_balance_summary').select('*').eq('year', year).eq('leave_type_code', 'annual')) as Bal[],
  });

  const rows = useMemo(() => (reqs.data ?? []).filter((r) => !q || `${r.employee?.full_name} ${r.employee?.employee_code}`.toLowerCase().includes(q.toLowerCase())), [reqs.data, q]);
  const balOf = (id: string) => bal.data?.find((b) => b.employee_id === id);

  const refresh = () => { qc.invalidateQueries({ queryKey: ['leave'] }); qc.invalidateQueries({ queryKey: ['leave-balance'] }); qc.invalidateQueries({ queryKey: ['pending-counts'] }); };
  const decide = useMutation({
    mutationFn: async ({ r, status }: { r: LeaveReq; status: 'approved' | 'rejected' }) => {
      must(await supabase.from('leave_requests').update({ status, reviewed_by: session!.user.id, reviewed_at: new Date().toISOString(), decision_reason: reason.trim() || null }).eq('id', r.id).eq('status', 'pending').select('id').single());
      return status;
    },
    onSuccess: (s) => { toast(s === 'approved' ? 'Leave approved' : 'Leave rejected'); setOpen(null); setReason(''); refresh(); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const saveBal = useMutation({
    mutationFn: async (items: { employee_id: string; entitled: number }[]) => {
      must(await supabase.from('leave_balances').upsert(items.map((i) => ({ employee_id: i.employee_id, year, leave_type_code: 'annual', entitled_days: i.entitled })), { onConflict: 'employee_id,year,leave_type_code' }));
    },
    onSuccess: () => { toast('Balance saved'); setAdjust(null); setBulk(null); refresh(); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  const exportCsv = () => csvDownload(`leave-${tab}.csv`, [
    ['Employee', 'ID', 'Type', 'Start', 'End', 'Half day', 'Workdays', 'Reason', 'Status', 'Decision note'],
    ...rows.map((r) => [r.employee?.full_name, r.employee?.employee_code, TYPE[r.leave_type_code] ?? r.leave_type_code, r.start_date, r.end_date, r.is_half_day ? `Shift ${r.half_day_shift}` : '', r.workdays_count, r.reason, r.status, r.decision_reason]),
  ]);

  return (
    <>
      <PageHeader title="Leave & permission" sub="Requests from the app. Leave types and their rules are set in Settings." actions={<Button onClick={exportCsv} disabled={!rows.length}>Export CSV</Button>} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs<Tab> value={tab} onChange={setTab} items={[{ value: 'pending', label: 'Pending', count: tab === 'pending' ? rows.length : undefined }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }, { value: 'all', label: 'All' }]} />
        <SearchInput value={q} onChange={setQ} placeholder="Search employee" />
      </div>
      <Card className="overflow-hidden">
        {reqs.isLoading ? <Loading /> : reqs.error ? <div className="p-4"><ErrorBox error={friendlyError(reqs.error)} onRetry={() => reqs.refetch()} /></div> : rows.length === 0 ? <Empty title={tab === 'pending' ? 'No pending leave requests' : 'Nothing here'} /> : (
          <div className="overflow-x-auto">
            <table className="t min-w-[920px]">
              <thead><tr><th scope="col" style={{ width: '19%' }}>Employee</th><th scope="col" style={{ width: '14%' }}>Type</th><th scope="col" style={{ width: '17%' }}>Dates</th><th scope="col" style={{ width: '9%' }}>Workdays</th><th scope="col" style={{ width: '12%' }}>Annual left</th><th scope="col" style={{ width: '9%' }}>Files</th><th scope="col" style={{ width: '10%' }}>Status</th><th scope="col" style={{ width: '10%' }}><span className="sr-only">Open</span></th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const b = balOf(r.employee_id);
                  return (
                    <tr key={r.id} className="clickable" onClick={() => { setOpen(r); setReason(''); }}>
                      <th scope="row"><EmpCell name={r.employee?.full_name} code={r.employee?.employee_code} /></th>
                      <td className="font-semibold">{TYPE[r.leave_type_code] ?? r.leave_type_code}{r.is_half_day ? ' · half day' : ''}</td>
                      <td>{dates(r)}</td>
                      <td className="num">{r.workdays_count}</td>
                      <td className="num">{r.leave_type_code === 'annual' ? (b ? `${b.remaining_days} days` : 'Not set') : '—'}</td>
                      <td>{r.attachment_paths?.length ? `${r.attachment_paths.length} file${r.attachment_paths.length > 1 ? 's' : ''}` : '—'}</td>
                      <td><Chip tone={TONE[r.status] ?? 'mute'}>{cap(r.status)}</Chip></td>
                      <td><span className="font-bold text-primary">{r.status === 'pending' ? 'Review' : 'View'}</span></td>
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
          <div><h2 className="m-0 text-base font-bold">Annual leave balance · {year}</h2><p className="mt-0.5 mb-0 text-xs text-subtle">Pending requests are already counted in “Left”.</p></div>
          <Button size="sm" onClick={() => setBulk(12)}>Set balance for everyone</Button>
        </div>
        {people.isLoading || bal.isLoading ? <Loading /> : (
          <div className="overflow-x-auto">
            <table className="t min-w-[600px]">
              <thead><tr><th scope="col" style={{ width: '34%' }}>Employee</th><th scope="col" className="text-right" style={{ width: '14%' }}>Entitled</th><th scope="col" className="text-right" style={{ width: '13%' }}>Used</th><th scope="col" className="text-right" style={{ width: '13%' }}>Pending</th><th scope="col" className="text-right" style={{ width: '13%' }}>Left</th><th scope="col" style={{ width: '13%' }}><span className="sr-only">Adjust</span></th></tr></thead>
              <tbody>
                {(people.data ?? []).map((p) => {
                  const b = balOf(p.id);
                  return (
                    <tr key={p.id}>
                      <th scope="row"><EmpCell name={p.full_name} code={p.employee_code} /></th>
                      <td className="num text-right">{b ? b.total_days : <Chip tone="warn">Not set</Chip>}</td>
                      <td className="num text-right">{b?.used_days ?? '—'}</td>
                      <td className="num text-right">{b?.pending_days ?? '—'}</td>
                      <td className="num text-right font-bold">{b?.remaining_days ?? '—'}</td>
                      <td><Button size="sm" variant="ghost" onClick={() => setAdjust({ id: p.id, name: p.full_name ?? '', entitled: b ? Number(b.total_days) : 12 })}>{b ? 'Adjust' : 'Set'}</Button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? `${TYPE[open.leave_type_code] ?? 'Leave'} · ${open.employee?.full_name ?? ''}` : ''}>
        {open && (
          <>
            <div className="flex flex-wrap gap-2"><Chip tone={TONE[open.status] ?? 'mute'}>{cap(open.status)}</Chip>{open.is_half_day && <Chip>Half day · Shift {open.half_day_shift}</Chip>}</div>
            <div className="grid grid-cols-2 gap-3 text-[13px]">
              <div><span className="text-subtle">Dates</span><br /><b>{dates(open)}</b></div>
              <div><span className="text-subtle">Workdays counted</span><br /><b>{open.workdays_count}</b></div>
              <div><span className="text-subtle">Sent</span><br /><b>{fmtDateTime(open.created_at)}</b></div>
              {open.leave_type_code === 'annual' && <div><span className="text-subtle">Annual left (incl. this)</span><br /><b>{balOf(open.employee_id)?.remaining_days ?? 'Not set'}</b></div>}
            </div>
            <div className="rounded-xl bg-page p-3 text-[13px] leading-relaxed">{open.reason}</div>
            {!!open.attachment_paths?.length && <div className="grid grid-cols-3 gap-2">{open.attachment_paths.map((p) => p.toLowerCase().endsWith('.pdf')
              ? <a key={p} href="#" onClick={async (e) => { e.preventDefault(); const { data } = await supabase.storage.from('leave-attachments').createSignedUrl(p, 600); if (data) window.open(data.signedUrl, '_blank'); }} className="flex h-24 items-center justify-center rounded-xl bg-line text-xs font-bold">Open PDF</a>
              : <StorageImage key={p} bucket="leave-attachments" path={p} alt="Attachment" className="h-24 w-full" />)}</div>}
            {open.status === 'pending' ? (
              <>
                <Field label="Note for the employee (required to reject)"><textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={textareaCls} /></Field>
                <div className="flex gap-2.5">
                  <Button variant="danger" className="flex-1" disabled={decide.isPending || !reason.trim()} onClick={() => decide.mutate({ r: open, status: 'rejected' })}>Reject</Button>
                  <Button variant="primary" className="flex-1" disabled={decide.isPending} onClick={() => decide.mutate({ r: open, status: 'approved' })}>Approve</Button>
                </div>
                <p className="m-0 text-xs text-subtle">The employee gets a notification. Approved days skip Clock In and are not counted as absent.</p>
              </>
            ) : open.decision_reason ? <div className="text-[13px]"><b>Note:</b> {open.decision_reason}</div> : null}
          </>
        )}
      </Drawer>

      <Drawer open={!!adjust} onClose={() => setAdjust(null)} title={`Annual leave ${year} · ${adjust?.name ?? ''}`}>
        {adjust && (
          <>
            <Field label="Entitled days this year"><input type="number" min={0} max={60} step={0.5} value={adjust.entitled} onChange={(e) => setAdjust({ ...adjust, entitled: Number(e.target.value) })} className={inputCls} /></Field>
            <Button variant="primary" disabled={saveBal.isPending} onClick={() => saveBal.mutate([{ employee_id: adjust.id, entitled: adjust.entitled }])}>Save</Button>
          </>
        )}
      </Drawer>
      <Drawer open={bulk != null} onClose={() => setBulk(null)} title={`Set annual leave for everyone · ${year}`}>
        <Field label="Entitled days for every active employee"><input type="number" min={0} max={60} step={0.5} value={bulk ?? 12} onChange={(e) => setBulk(Number(e.target.value))} className={inputCls} /></Field>
        <p className="m-0 text-[13px] text-muted">This overwrites the entitled days of all {people.data?.length ?? 0} active employees for {year}. Used and pending days are kept.</p>
        <Button variant="primary" disabled={saveBal.isPending || !people.data?.length} onClick={() => saveBal.mutate((people.data ?? []).map((p) => ({ employee_id: p.id, entitled: bulk ?? 12 })))}>Apply to everyone</Button>
      </Drawer>
    </>
  );
}
