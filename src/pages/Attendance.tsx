import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useDaily, liveStatus } from '../lib/queries';
import { friendlyError } from '../lib/supabase';
import { csvDownload, fmtDate, fmtDuration, fmtTime, todayWib } from '../lib/format';
import { Button, Card, Chip, EmpCell, Empty, ErrorBox, Field, inputCls, Loading, PageHeader, SearchInput, Select } from '../components/ui';

const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'completed', label: 'Completed' },
  { value: 'in_progress', label: 'On duty' },
  { value: 'late', label: 'Late' },
  { value: 'missing', label: 'Missing Break / Clock Out' },
  { value: 'on_leave', label: 'On leave' },
  { value: 'absent', label: 'Absent / not clocked in' },
];

export default function Attendance() {
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? todayWib();
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const daily = useDaily(date);
  const all = daily.data ?? [];

  const rows = useMemo(() => all.filter((r) => {
    if (q && !`${r.full_name} ${r.employee_code} ${r.email}`.toLowerCase().includes(q.toLowerCase())) return false;
    switch (status) {
      case 'all': return true;
      case 'late': return r.late_minutes > 0;
      case 'missing': return r.day_status === 'missing_break' || r.day_status === 'missing_clock_out';
      case 'absent': return ['absent', 'not_started', 'manual_pending'].includes(r.day_status);
      default: return r.day_status === status;
    }
  }), [all, q, status]);

  const count = (f: (s: string) => boolean) => all.filter((r) => f(r.day_status)).length;

  const exportCsv = () => csvDownload(`attendance-${date}.csv`, [
    ['Date', 'Employee', 'ID', 'Status', 'Clock In', 'Break', 'After Break', 'Clock Out', 'Counted (h)', 'Overtime (h)', 'Late (min)', 'Location', 'Manual', 'Outside'],
    ...rows.map((r) => [date, r.full_name, r.employee_code, liveStatus(r).label, fmtTime(r.clock_in_at), fmtTime(r.break_at), fmtTime(r.after_break_at), fmtTime(r.clock_out_at),
      (r.worked_seconds / 3600).toFixed(2), (Number(r.overtime_seconds) / 3600).toFixed(2), r.late_minutes, r.location_name, r.is_manual ? 'yes' : '', r.has_outside ? 'yes' : '']),
  ]);

  // Split-shift rows describe the header; single-session rows have no Shift 2.
  const first = all.find((r) => r.shift2_start);
  const hasSingle = all.some((r) => !r.shift2_start);
  return (
    <>
      <PageHeader title="Daily attendance"
        sub={first ? `${fmtDate(date)} · Shift 1 ${fmtTime(first.shift1_start)}–${fmtTime(first.shift1_end)} · Shift 2 from ${fmtTime(first.shift2_start)} (WIB)${hasSingle ? ' · plus single-session schedules' : ''}` : `${fmtDate(date)} (WIB)`}
        actions={<Button onClick={exportCsv} disabled={!rows.length}>Export CSV</Button>} />

      <Card className="flex flex-wrap items-end gap-3 p-4">
        <Field label="Date"><input type="date" value={date} max={todayWib()} onChange={(e) => setParams(e.target.value ? { date: e.target.value } : {})} className={`${inputCls} h-10`} /></Field>
        <Select label="Status" value={status} onChange={setStatus} options={STATUS_OPTIONS} />
        <div className="flex-1" />
        <SearchInput value={q} onChange={setQ} placeholder="Search name or ID" />
      </Card>

      {all.length > 0 && (
        <section aria-label="Summary" className="flex flex-wrap gap-2">
          <Chip>{all.length} scheduled</Chip>
          <Chip tone="ok">{count((s) => s === 'completed')} completed</Chip>
          <Chip tone="ok">{count((s) => s === 'in_progress')} on duty</Chip>
          <Chip tone="warn">{all.filter((r) => r.late_minutes > 0).length} late</Chip>
          <Chip tone="warn">{count((s) => s === 'missing_break' || s === 'missing_clock_out')} missing Break / Clock Out</Chip>
          <Chip tone="info">{count((s) => s === 'on_leave')} on leave</Chip>
          <Chip tone="bad">{count((s) => s === 'absent')} absent</Chip>
        </section>
      )}

      <Card className="overflow-hidden">
        {daily.isLoading ? <Loading /> : daily.error ? <div className="p-4"><ErrorBox error={friendlyError(daily.error)} onRetry={() => daily.refetch()} /></div> : rows.length === 0 ? (
          <Empty title={all.length ? 'No matches' : 'No one was scheduled'} text={all.length ? 'Try another filter.' : 'Weekends and days without shift assignments are empty.'} />
        ) : (
          <div className="overflow-x-auto">
            <table className="t min-w-[980px]">
              <thead><tr>
                <th scope="col" style={{ width: '18%' }}>Employee</th><th scope="col" style={{ width: '13%' }}>Shift 1 · In → Break</th><th scope="col" style={{ width: '14%' }}>Shift 2 · After Break → Out</th>
                <th scope="col" style={{ width: '9%' }}>Counted</th><th scope="col" style={{ width: '8%' }}>Overtime</th><th scope="col" style={{ width: '16%' }}>Location</th><th scope="col" style={{ width: '16%' }}>Status</th><th scope="col" style={{ width: '6%' }}><span className="sr-only">Open</span></th>
              </tr></thead>
              <tbody>
                {rows.map((r) => {
                  const s = liveStatus(r);
                  return (
                    <tr key={r.employee_id} className={r.session_id ? 'clickable' : ''} onClick={() => r.session_id && nav(`/attendance/${r.session_id}`)}>
                      <th scope="row"><EmpCell name={r.full_name} code={r.employee_code} /></th>
                      {r.shift2_start ? <>
                        <td className="num">{fmtTime(r.clock_in_at)} → {fmtTime(r.break_at)}</td>
                        <td className="num">{fmtTime(r.after_break_at)} → {fmtTime(r.clock_out_at)}</td>
                      </> : <>
                        <td className="num">{fmtTime(r.clock_in_at)} → {fmtTime(r.clock_out_at)}</td>
                        <td className="text-xs text-subtle">Single session · {fmtTime(r.shift1_start)}–{fmtTime(r.shift1_end)}</td>
                      </>}
                      <td className="num font-bold">{fmtDuration(r.worked_seconds)}</td>
                      <td className="num">{fmtDuration(Number(r.overtime_seconds))}</td>
                      <td>{r.day_status === 'on_leave' ? `Leave · ${r.leave_type ?? ''}` : r.is_manual ? 'Manual Clock In' : r.location_name ?? '—'}{r.has_outside ? ' · outside' : ''}</td>
                      <td><div className="flex flex-wrap gap-1"><Chip tone={s.tone}>{s.label}</Chip>{r.reviewed_at && <Chip tone="mute">Reviewed</Chip>}</div></td>
                      <td>{r.session_id ? <span className="font-bold text-primary">View</span> : null}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="m-0 text-xs text-subtle">Counted = hours from the server: each shift counts at most 4h from shift start, even when Break or Clock Out happened later. Unfinished sessions close automatically when the next Clock In window opens.</p>
    </>
  );
}
