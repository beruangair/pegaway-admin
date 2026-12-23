import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { usePendingCounts, useDaily, liveStatus } from '../lib/queries';
import { addDays, fmtDate, fmtDateTime, fmtDuration, fmtTime, todayWib } from '../lib/format';
import { Card, Chip, EmpCell, ErrorBox, Loading, PageHeader, Stat } from '../components/ui';

interface ReviewRow { session_id: string; business_date: string; closure: string; worked_seconds: number; employee_id: string; profiles: { full_name: string | null } | null }
interface SecRow { id: string; created_at: string; kind: string; attempted_event_type: string | null; details: { exempt?: boolean } | null; profiles: { full_name: string | null } | null }

export default function Dashboard() {
  const today = todayWib();
  const nav = useNavigate();
  const daily = useDaily(today);
  const counts = usePendingCounts();

  const review = useQuery({
    queryKey: ['needs-review'],
    queryFn: async () => {
      const rows = must(await supabase
        .from('attendance_session_summary')
        .select('session_id, business_date, closure, worked_seconds, employee_id')
        .in('closure', ['missing_break', 'missing_clock_out'])
        .is('reviewed_at', null)
        .gte('business_date', addDays(today, -7))
        .order('business_date', { ascending: false })
        .limit(6)) as Omit<ReviewRow, 'profiles'>[];
      const ids = [...new Set(rows.map((r) => r.employee_id))];
      const names = ids.length ? must(await supabase.from('profiles').select('id, full_name').in('id', ids)) as { id: string; full_name: string | null }[] : [];
      return rows.map((r) => ({ ...r, profiles: { full_name: names.find((n) => n.id === r.employee_id)?.full_name ?? null } })) as ReviewRow[];
    },
  });

  const sec = useQuery({
    queryKey: ['sec-recent'],
    queryFn: async () => must(await supabase
      .from('attendance_security_logs')
      .select('id, created_at, kind, attempted_event_type, details, profiles:employee_id(full_name)')
      .gte('created_at', new Date(Date.now() - 2 * 86400_000).toISOString())
      .order('created_at', { ascending: false })
      .limit(3)) as unknown as SecRow[],
  });

  const rows = daily.data ?? [];
  const scheduled = rows.filter((r) => r.day_status !== 'holiday').length;
  const onDuty = rows.filter((r) => r.day_status === 'in_progress').length;
  const late = rows.filter((r) => r.late_minutes > 0).length;
  const notIn = rows.filter((r) => ['not_started', 'absent', 'manual_pending'].includes(r.day_status)).length;
  const onLeave = rows.filter((r) => r.day_status === 'on_leave').length;
  const c = counts.data;
  const pendingTotal = c ? c.manual + c.outside + c.overtime + c.leave + c.reimb : 0;
  // The banner describes the split shift, so pick a row that has a Shift 2.
  const first = rows.find((r): r is typeof r & { shift2_start: string } => !!r.shift2_start);
  const now = new Date();
  const shiftNow = first
    ? now < new Date(first.shift1_start) ? 'Before Shift 1'
      : now <= new Date(first.shift1_end) ? 'Shift 1 running'
      : now < new Date(first.shift2_start) ? 'Break time'
      : now <= new Date(first.expected_clock_out_at) ? 'Shift 2 running' : 'Day finished'
    : null;

  return (
    <>
      <PageHeader title="Dashboard" sub={`${fmtDate(today)} · all times WIB`} actions={<Link to="/attendance" className="inline-flex h-10 items-center rounded-xl border border-input bg-white px-4 text-sm font-bold text-ink">Open daily attendance</Link>} />

      {first && (
        <section className="flex flex-wrap items-center gap-3 rounded-2xl bg-brand-surface px-5 py-4 text-white">
          <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold">Now {fmtTime(now.toISOString())} · {shiftNow}</span>
          <span className="text-sm font-semibold">Shift 1 {fmtTime(first.shift1_start)} – {fmtTime(first.shift1_end)}</span>
          <span className="text-primary-soft">·</span>
          <span className="text-sm font-semibold">Shift 2 {fmtTime(first.shift2_start)} – {fmtTime(addMinutes(first.shift2_start, 240))}</span>
          <span className="flex-1" />
          <span className="text-[13px] text-primary-soft">Clock In closes {fmtTime(addMinutes(first.shift1_start, 15))} · After Break opens {fmtTime(addMinutes(first.shift2_start, -15))}</span>
        </section>
      )}

      <section aria-label="Today in numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="On duty now" value={<>{onDuty}<span className="text-sm font-semibold text-subtle"> / {scheduled}</span></>} note="scheduled today" tone="ok" />
        <Stat label="Late Clock In" value={late} note="after shift start" tone="warn" />
        <Stat label="Not clocked in" value={notIn} note={onLeave ? `${onLeave} on approved leave` : 'no approved leave'} tone="bad" />
        <Stat label="Pending approvals" value={pendingTotal} note={<Link to="/approvals">Review now</Link>} tone="info" />
        <Stat label="Missing Break / Clock Out" value={review.data?.length ?? '—'} note="last 7 days, not reviewed" tone="warn" />
      </section>

      <div className="flex flex-wrap items-start gap-5">
        <Card className="min-w-0 flex-[999_1_520px] overflow-hidden">
          <div className="flex items-center justify-between px-4 pt-4 pb-3"><h2 className="m-0 text-base font-bold">Live attendance</h2><span className="text-xs text-subtle">updates every minute</span></div>
          {daily.isLoading ? <Loading /> : daily.error ? <div className="p-4"><ErrorBox error={friendlyError(daily.error)} onRetry={() => daily.refetch()} /></div> : rows.length === 0 ? (
            <p className="px-4 pb-6 text-sm text-muted">No one is scheduled today.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="t min-w-[620px]">
                <thead><tr><th scope="col" style={{ width: '30%' }}>Employee</th><th scope="col" style={{ width: '20%' }}>Status</th><th scope="col" style={{ width: '12%' }}>Clock In</th><th scope="col" style={{ width: '24%' }}>Location</th><th scope="col" style={{ width: '14%' }}>Counted</th></tr></thead>
                <tbody>
                  {rows.map((r) => {
                    const s = liveStatus(r);
                    return (
                      <tr key={r.employee_id} className={r.session_id ? 'clickable' : ''} onClick={() => r.session_id && nav(`/attendance/${r.session_id}`)}>
                        <th scope="row"><EmpCell name={r.full_name} code={r.employee_code} /></th>
                        <td><Chip tone={s.tone}>{s.label}</Chip></td>
                        <td className="num">{fmtTime(r.clock_in_at)}</td>
                        <td>{r.day_status === 'on_leave' ? `Leave · ${r.leave_type ?? ''}` : r.location_name ?? '—'}{r.has_outside ? ' · outside' : ''}</td>
                        <td className="num font-semibold">{fmtDuration(r.worked_seconds)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
          <Card className="p-4">
            <div className="mb-2 flex items-center justify-between"><h2 className="m-0 text-base font-bold">Waiting for you</h2><Link to="/approvals" className="text-[13px] font-bold">See all</Link></div>
            {[
              ['Manual Clock In', c?.manual, '/approvals?tab=manual_clock_in'],
              ['Outside location', c?.outside, '/approvals?tab=out_of_geofence'],
              ['Overtime', c?.overtime, '/approvals?tab=overtime'],
              ['Leave & permission', c?.leave, '/leave'],
              ['Reimbursements', c?.reimb, '/reimbursements'],
            ].map(([label, n, to], i, arr) => (
              <Link key={label as string} to={to as string} className={`flex items-center justify-between py-2.5 text-ink ${i < arr.length - 1 ? 'border-b border-line-soft' : ''}`}>
                <span className="text-sm">{label}</span>
                <Chip tone={n ? 'warn' : 'mute'}>{n ?? '—'}</Chip>
              </Link>
            ))}
          </Card>
          <Card className="p-4">
            <h2 className="m-0 mb-2 text-base font-bold">Needs review</h2>
            {review.isLoading ? <Loading /> : (review.data?.length ?? 0) === 0 && (sec.data?.length ?? 0) === 0 ? (
              <p className="m-0 text-[13px] text-muted">Nothing to review.</p>
            ) : (
              <>
                {review.data?.map((r) => (
                  <Link key={r.session_id} to={`/attendance/${r.session_id}`} className="flex flex-col border-b border-line-soft py-2.5 text-ink last:border-0">
                    <span className="text-sm font-semibold">{r.profiles?.full_name ?? 'Employee'} · {fmtDate(r.business_date, { year: false })}</span>
                    <span className="text-xs text-warn-strong">{r.closure === 'missing_break' ? 'Missing Break' : 'Missing Clock Out'} · counted {fmtDuration(r.worked_seconds)}</span>
                  </Link>
                ))}
                {sec.data?.map((s) => (
                  <Link key={s.id} to="/security" className="flex flex-col border-b border-line-soft py-2.5 text-ink last:border-0">
                    <span className="text-sm font-semibold">{s.profiles?.full_name ?? 'Employee'} · {fmtDateTime(s.created_at)}</span>
                    <span className="text-xs text-bad">{s.kind === 'mock_location' ? (s.details?.exempt ? 'Mock location (exempt)' : 'Mock location blocked') : s.kind.replace(/_/g, ' ')}{s.attempted_event_type ? ` at ${s.attempted_event_type.replace(/_/g, ' ')}` : ''}</span>
                  </Link>
                ))}
              </>
            )}
          </Card>
        </aside>
      </div>
    </>
  );
}

function addMinutes(ts: string, m: number) {
  return new Date(new Date(ts).getTime() + m * 60_000).toISOString();
}
