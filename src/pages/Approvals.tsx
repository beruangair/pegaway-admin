import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { fmtDate, fmtDateTime, fmtTime, newKey } from '../lib/format';
import { usePendingCounts } from '../lib/queries';
import { overtimeRuleText, useOvertimeSettings } from '../components/OvertimeLimit';
import { Button, Card, Chip, EmpCell, Empty, ErrorBox, Field, Loading, PageHeader, SearchInput, StorageImage, Tabs, textareaCls, toast } from '../components/ui';

type Tab = 'pending' | 'manual_clock_in' | 'out_of_geofence' | 'overtime' | 'history';
interface Req {
  id: string; employee_id: string; request_type: string; requested_event_type: string; business_date: string; scheduled_start_at: string; requested_attendance_at: string;
  latitude: number; longitude: number; gps_accuracy_meters: number; geofence_distance_meters: number; selfie_path: string | null; reason: string; status: string;
  reviewed_at: string | null; decision_reason: string | null; created_at: string;
  employee: { full_name: string | null; employee_code: string | null } | null;
  reviewer: { full_name: string | null } | null;
  work_locations: { name: string; radius_meters: number } | null;
}

const TYPE_LABEL: Record<string, string> = { manual_clock_in: 'Manual Clock In', out_of_geofence: 'Outside location', overtime: 'Overtime' };
const EV_LABEL: Record<string, string> = { clock_in: 'Clock In', break: 'Break', after_break: 'After Break', clock_out: 'Clock Out', overtime_in: 'Overtime In', overtime_out: 'Overtime Out' };
const STATUS_TONE: Record<string, 'warn' | 'ok' | 'bad' | 'mute'> = { pending: 'warn', approved: 'ok', rejected: 'bad', cancelled: 'mute' };

function title(r: Req) {
  if (r.request_type === 'out_of_geofence') return `Outside location · ${EV_LABEL[r.requested_event_type] ?? r.requested_event_type}`;
  return TYPE_LABEL[r.request_type] ?? r.request_type;
}

export default function Approvals() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) ?? 'pending';
  const ot = useOvertimeSettings();
  const [q, setQ] = useState('');
  const [selId, setSelId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const qc = useQueryClient();
  const counts = usePendingCounts();

  const list = useQuery({
    queryKey: ['requests', tab],
    queryFn: async () => {
      let qb = supabase.from('attendance_requests').select(
        'id, employee_id, request_type, requested_event_type, business_date, scheduled_start_at, requested_attendance_at, latitude, longitude, gps_accuracy_meters, geofence_distance_meters, selfie_path, reason, status, reviewed_at, decision_reason, created_at,' +
        ' employee:profiles!attendance_requests_employee_id_fkey(full_name, employee_code), reviewer:profiles!attendance_requests_reviewed_by_fkey(full_name), work_locations(name, radius_meters)');
      if (tab === 'history') qb = qb.neq('status', 'pending').order('reviewed_at', { ascending: false, nullsFirst: false }).limit(100);
      else {
        qb = qb.eq('status', 'pending').order('created_at', { ascending: true });
        if (tab !== 'pending') qb = qb.eq('request_type', tab);
      }
      return must(await qb) as unknown as Req[];
    },
    refetchInterval: 60_000,
  });

  const rows = useMemo(() => (list.data ?? []).filter((r) => !q || `${r.employee?.full_name} ${r.employee?.employee_code}`.toLowerCase().includes(q.toLowerCase())), [list.data, q]);
  const sel = rows.find((r) => r.id === selId) ?? rows[0] ?? null;
  useEffect(() => { setReason(''); }, [sel?.id]);

  const decide = useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) => {
      const res = must(await supabase.rpc('review_attendance_request_json', { p_request_id: id, p_decision: decision, p_reason: reason.trim() || null, p_idempotency_key: newKey() })) as { success: boolean; message?: string };
      if (!res.success) throw new Error(res.message ?? 'Could not save the decision.');
      return decision;
    },
    onSuccess: (d) => {
      toast(d === 'approved' ? 'Approved · the employee can now complete the action' : 'Rejected · the employee is notified');
      setSelId(null);
      qc.invalidateQueries({ queryKey: ['requests'] });
      qc.invalidateQueries({ queryKey: ['pending-counts'] });
      qc.invalidateQueries({ queryKey: ['daily'] });
    },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  const c = counts.data;
  const setTab = (t: Tab) => { setSelId(null); setParams(t === 'pending' ? {} : { tab: t }); };

  return (
    <>
      <PageHeader title="Approvals" sub="Attendance requests from the app. Approving lets the employee complete the action in the app." />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs<Tab> value={tab} onChange={setTab} items={[
          { value: 'pending', label: 'All pending', count: c ? c.manual + c.outside + c.overtime : undefined },
          { value: 'manual_clock_in', label: 'Manual Clock In', count: c?.manual },
          { value: 'out_of_geofence', label: 'Outside location', count: c?.outside },
          { value: 'overtime', label: 'Overtime', count: c?.overtime },
          { value: 'history', label: 'History' },
        ]} />
        <SearchInput value={q} onChange={setQ} placeholder="Search employee" />
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <Card className="min-w-0 flex-[999_1_520px] overflow-hidden">
          {list.isLoading ? <Loading /> : list.error ? <div className="p-4"><ErrorBox error={friendlyError(list.error)} onRetry={() => list.refetch()} /></div> : rows.length === 0 ? (
            <Empty title={tab === 'history' ? 'No decisions yet' : 'All caught up'} text={tab === 'history' ? undefined : 'There are no pending requests here.'} />
          ) : (
            <div className="overflow-x-auto">
              <table className="t min-w-[640px]">
                <thead><tr><th scope="col" style={{ width: '24%' }}>Employee</th><th scope="col" style={{ width: '30%' }}>Request</th><th scope="col" style={{ width: '14%' }}>Sent</th><th scope="col" style={{ width: '20%' }}>Reason</th><th scope="col" style={{ width: '12%' }}>Status</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className={`clickable ${sel?.id === r.id ? 'selected' : ''}`} onClick={() => setSelId(r.id)}>
                      <th scope="row"><EmpCell name={r.employee?.full_name} code={r.employee?.employee_code} /></th>
                      <td><div className="flex flex-col"><span className="font-semibold">{title(r)}</span><span className="text-xs text-subtle">{fmtDate(r.business_date, { year: false })}</span></div></td>
                      <td className="num">{fmtDateTime(r.created_at)}</td>
                      <td><span className="line-clamp-2">{r.reason}</span></td>
                      <td><Chip tone={STATUS_TONE[r.status] ?? 'mute'}>{r.status[0].toUpperCase() + r.status.slice(1)}</Chip></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {sel && (
          <Card className="flex min-w-0 flex-[1_1_340px] flex-col gap-3.5 p-5">
            <div className="flex items-center justify-between gap-2"><h2 className="m-0 text-[17px] font-bold">{title(sel)}</h2><Chip tone={STATUS_TONE[sel.status] ?? "mute"}>{sel.status[0].toUpperCase() + sel.status.slice(1)}</Chip></div>
            <p className="m-0 text-[13px] text-muted">{sel.employee?.full_name} · {sel.employee?.employee_code ?? ''} · sent {fmtDateTime(sel.created_at)}</p>
            <div className="flex gap-3">
              <StorageImage bucket="attendance-evidence" path={sel.selfie_path} alt="Request selfie" className="h-32 w-[104px] shrink-0" />
              <div className="flex flex-col gap-1.5 text-[13px]">
                <div><span className="text-subtle">Workday</span><br /><b>{fmtDate(sel.business_date)} · shift starts {fmtTime(sel.scheduled_start_at)}</b></div>
                <div><span className="text-subtle">Location</span><br /><b>{sel.work_locations?.name ?? '—'} · {Math.round(sel.geofence_distance_meters)} m</b>{' '}
                  {sel.work_locations && <Chip tone={sel.geofence_distance_meters <= sel.work_locations.radius_meters ? 'ok' : 'warn'}>{sel.geofence_distance_meters <= sel.work_locations.radius_meters ? 'Within zone' : 'Outside zone'}</Chip>}</div>
                <div><span className="text-subtle">GPS accuracy</span><br /><b>±{Math.round(sel.gps_accuracy_meters)} m</b> · <a href={`https://www.google.com/maps?q=${sel.latitude},${sel.longitude}`} target="_blank" rel="noreferrer">Open map</a></div>
              </div>
            </div>
            <div className="rounded-xl bg-page p-3 text-[13px] leading-relaxed">{sel.reason}</div>
            {sel.status === 'pending' ? (
              <>
                <div className="rounded-xl bg-warn-bg p-3 text-xs leading-relaxed text-warn">
                  {sel.request_type === 'overtime' ? `After approval the employee can tap Overtime In. ${overtimeRuleText(ot.data)}`
                    : sel.request_type === 'manual_clock_in' ? 'After approval the employee taps "Complete Clock In" in the app. Work time counts from that moment.'
                    : 'After approval the employee taps "Complete" in the app to record the action.'}
                </div>
                <Field label="Reason for the employee (required to reject)"><textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Please clock in on time tomorrow" className={textareaCls} /></Field>
                <div className="flex gap-2.5">
                  <Button variant="danger" className="flex-1" disabled={decide.isPending || !reason.trim()} onClick={() => decide.mutate({ id: sel.id, decision: 'rejected' })}>Reject</Button>
                  <Button variant="primary" className="flex-1" disabled={decide.isPending} onClick={() => decide.mutate({ id: sel.id, decision: 'approved' })}>Approve</Button>
                </div>
                <p className="m-0 text-xs text-subtle">Every decision is saved to the approval history with your name and time. You can't review your own requests.</p>
              </>
            ) : (
              <div className="text-[13px] leading-relaxed"><b>{sel.status === 'approved' ? 'Approved' : 'Rejected'}</b> by {sel.reviewer?.full_name ?? 'admin'} · {fmtDateTime(sel.reviewed_at)}{sel.decision_reason && <><br />“{sel.decision_reason}”</>}</div>
            )}
          </Card>
        )}
      </div>
    </>
  );
}
