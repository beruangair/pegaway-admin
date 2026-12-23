import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { fmtDate, fmtDateTime, fmtDuration, fmtTime } from '../lib/format';
import { Button, Card, Chip, ErrorBox, Field, Loading, PageHeader, StorageImage, textareaCls, toast } from '../components/ui';
import { useDetailCrumb } from '../lib/crumbs';

interface Summary {
  session_id: string; employee_id: string; business_date: string; status: string; clock_in_at: string | null; break_at: string | null; after_break_at: string | null; clock_out_at: string | null;
  overtime_in_at: string | null; overtime_out_at: string | null; shift1_start: string | null; shift1_end: string | null; shift2_start: string | null; expected_clock_out_at: string | null;
  workday_closes_at: string; closure: string; break_late: boolean; clock_out_after_schedule: boolean; shift1_seconds: number; shift2_seconds: number; worked_seconds: number; overtime_seconds: number;
  reviewed_at: string | null; reviewed_by: string | null; review_note: string | null; count_shift2: boolean;
}
interface Ev { id: string; event_type: string; occurred_at: string; latitude: number; longitude: number; gps_accuracy_meters: number; selfie_path: string; request_id: string | null; work_locations: { name: string; latitude: number; longitude: number; radius_meters: number } | null }

const EV_LABEL: Record<string, string> = { clock_in: 'Clock In', break: 'Break', after_break: 'After Break', clock_out: 'Clock Out', overtime_in: 'Overtime In', overtime_out: 'Overtime Out' };
const CLOSURE: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'info' | 'mute' }> = {
  completed: { label: 'Completed', tone: 'ok' }, in_progress: { label: 'In progress', tone: 'info' }, missing_break: { label: 'Missing Break', tone: 'warn' },
  missing_clock_out: { label: 'Missing Clock Out', tone: 'warn' }, cancelled: { label: 'Cancelled', tone: 'mute' }, not_started: { label: 'Not started', tone: 'mute' },
};

function distance(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const R = 6371000, toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(b.latitude - a.latitude), dLon = toR(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.latitude)) * Math.cos(toR(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

export default function AttendanceDetail() {
  const { sessionId = '' } = useParams();
  const qc = useQueryClient();
  const [note, setNote] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);

  const q = useQuery({
    queryKey: ['session', sessionId],
    queryFn: async () => {
      const s = must(await supabase.from('attendance_session_summary').select('*').eq('session_id', sessionId).single()) as Summary;
      const [prof, evs] = await Promise.all([
        supabase.from('profiles').select('full_name, employee_code').eq('id', s.employee_id).single(),
        supabase.from('attendance_events').select('id, event_type, occurred_at, latitude, longitude, gps_accuracy_meters, selfie_path, request_id, work_locations(name, latitude, longitude, radius_meters)').eq('session_id', sessionId).order('occurred_at'),
      ]);
      // Single-session schedules have a shift with no paired Shift 2.
      const sess = must(await supabase.from('attendance_sessions').select('shift_id').eq('id', sessionId).single()) as { shift_id: string | null };
      const shift = sess.shift_id
        ? must(await supabase.from('shifts').select('paired_shift_id').eq('id', sess.shift_id).single()) as { paired_shift_id: string | null }
        : null;
      return { s, single: !!shift && !shift.paired_shift_id, prof: must(prof) as { full_name: string | null; employee_code: string | null }, evs: must(evs) as unknown as Ev[] };
    },
  });

  useDetailCrumb(q.data ? `${q.data.prof.full_name ?? 'Employee'} · ${fmtDate(q.data.s.business_date, { year: false })}` : null);

  const review = useMutation({
    mutationFn: async (countShift2: boolean) => must(await supabase.rpc('admin_review_session', { p_session_id: sessionId, p_note: note ?? q.data?.s.review_note ?? '', p_count_shift2: countShift2 })),
    onSuccess: () => { toast('Review saved'); qc.invalidateQueries({ queryKey: ['session', sessionId] }); qc.invalidateQueries({ queryKey: ['daily'] }); qc.invalidateQueries({ queryKey: ['needs-review'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const cancel = useMutation({
    mutationFn: async () => must(await supabase.rpc('admin_cancel_session', { p_session_id: sessionId, p_reason: cancelReason })),
    onSuccess: () => { toast('Session cancelled'); setConfirmCancel(false); qc.invalidateQueries(); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox error={friendlyError(q.error)} onRetry={() => q.refetch()} />;
  const { s, single, prof, evs } = q.data;
  const cl = CLOSURE[s.closure] ?? { label: s.closure, tone: 'mute' as const };
  const missing = s.closure === 'missing_break' || s.closure === 'missing_clock_out';
  const byType = (t: string) => evs.find((e) => e.event_type === t);
  const steps: { type: string; at: string | null; note: string; late?: string }[] = single ? [
    { type: 'clock_in', at: s.clock_in_at, note: s.clock_in_at && s.shift1_start && s.clock_in_at > s.shift1_start ? `Late · counted from ${fmtTime(s.clock_in_at)}` : `Counted from ${fmtTime(s.shift1_start)}` },
    { type: 'clock_out', at: s.clock_out_at, note: s.clock_out_at ? `Counted ${fmtDuration(s.worked_seconds)}` : s.closure === 'missing_clock_out' ? `Not recorded · counted until ${fmtTime(s.shift1_end)}` : 'Not yet', late: s.clock_out_at && s.shift1_end && s.clock_out_at > s.shift1_end ? 'after scheduled time' : undefined },
  ] : [
    { type: 'clock_in', at: s.clock_in_at, note: s.clock_in_at && s.shift1_start && s.clock_in_at > s.shift1_start ? `Late · counted from ${fmtTime(s.clock_in_at)}` : `Counted from ${fmtTime(s.shift1_start)}` },
    { type: 'break', at: s.break_at, note: s.break_at ? `Shift 1 counted ${fmtDuration(s.shift1_seconds)}` : s.closure === 'missing_break' ? `Not recorded · Shift 1 counted until ${fmtTime(s.shift1_end)}` : 'Not yet', late: s.break_late ? 'after Shift 1 ended' : undefined },
    { type: 'after_break', at: s.after_break_at, note: s.after_break_at ? `Clock Out scheduled ${fmtTime(s.expected_clock_out_at)}` : 'Not yet' },
    { type: 'clock_out', at: s.clock_out_at, note: s.clock_out_at ? `Shift 2 counted ${fmtDuration(s.shift2_seconds)}` : s.closure === 'missing_clock_out' ? `Not recorded · Shift 2 counted until ${fmtTime(s.expected_clock_out_at)}` : 'Not yet', late: s.clock_out_after_schedule ? 'after scheduled time' : undefined },
  ];
  if (s.overtime_in_at) steps.push({ type: 'overtime_in', at: s.overtime_in_at, note: 'Approved overtime' }, { type: 'overtime_out', at: s.overtime_out_at, note: s.overtime_out_at ? `Counted ${fmtDuration(s.overtime_seconds)}` : 'Running' });

  return (
    <>
      <Link to={`/attendance?date=${s.business_date}`} className="inline-flex items-center gap-1.5 text-[13px] font-bold">← Daily attendance</Link>
      <PageHeader title={`${prof.full_name ?? 'Employee'} · ${fmtDate(s.business_date)}`}
        sub={`${prof.employee_code ?? ''}${prof.employee_code ? ' · ' : ''}${single ? `Single session ${fmtTime(s.shift1_start)}–${fmtTime(s.shift1_end)}` : `Shift 1 ${fmtTime(s.shift1_start)}–${fmtTime(s.shift1_end)} · Shift 2 ${fmtTime(s.shift2_start)}–${fmtTime(s.expected_clock_out_at)}`} · workday closes ${fmtDateTime(s.workday_closes_at)}`}
        actions={<><Chip tone={cl.tone}>{cl.label}</Chip>{s.break_late && <Chip>Late Break</Chip>}{s.reviewed_at && <Chip tone="ok">Reviewed</Chip>}</>} />

      <div className="flex flex-wrap items-start gap-5">
        <Card className="min-w-0 flex-[999_1_520px] px-5 py-4">
          <h2 className="m-0 text-base font-bold">Timeline</h2>
          <ul className="m-0 list-none p-0">
            {steps.map((st) => {
              const ev = byType(st.type);
              const loc = ev?.work_locations;
              return (
                <li key={st.type} className="flex gap-3.5 border-b border-line-soft py-3.5 last:border-0">
                  <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${st.at ? (st.late ? 'bg-warn-strong' : 'bg-ok') : 'bg-[#94A3B8]'}`} />
                  {ev ? <StorageImage bucket="attendance-evidence" path={ev.selfie_path} alt={`${EV_LABEL[st.type]} selfie`} className="h-14 w-14 shrink-0" /> : <div className="h-14 w-14 shrink-0 rounded-xl border border-dashed border-input" />}
                  <div className="flex flex-1 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-bold">{EV_LABEL[st.type]}</span><span className="num text-sm">{fmtTime(st.at)}</span>{st.late && <Chip tone="warn">{st.late}</Chip>}{ev?.request_id && <Chip tone="info">via approved request</Chip>}</div>
                    <span className="text-[13px] text-muted">{st.note}</span>
                    {ev && <span className="text-xs text-subtle">{loc ? `${loc.name} · ${distance(ev, loc)} m` : 'Location'} · GPS ±{Math.round(ev.gps_accuracy_meters)} m · {ev.latitude.toFixed(5)}, {ev.longitude.toFixed(5)}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 mb-0 text-xs text-subtle">Click a selfie to open it full size. Attendance events can't be edited; corrections are made with a review or by cancelling the session.</p>
        </Card>

        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
          <Card className="px-5 py-4">
            <h2 className="m-0 mb-2.5 text-base font-bold">Counted time</h2>
            {(single ? [['Regular (break deducted)', s.worked_seconds], ['Overtime', s.overtime_seconds]] : [['Shift 1', s.shift1_seconds], ['Shift 2', s.shift2_seconds], ['Overtime', s.overtime_seconds]]).map(([k, v]) => (
              <div key={k as string} className="flex justify-between py-2 text-sm"><span className="text-muted">{k}</span><span className="font-bold">{fmtDuration(Number(v))}</span></div>
            ))}
            <div className="mt-1 flex justify-between border-t border-line pt-2.5 text-[15px]"><span className="font-bold">Total</span><span className="font-extrabold">{fmtDuration(s.worked_seconds + Number(s.overtime_seconds))}</span></div>
            {!s.count_shift2 && <p className="mt-2 mb-0 text-xs text-warn-strong">Shift 2 set to 0h by an admin review.</p>}
          </Card>

          {s.closure !== 'cancelled' && (
            <Card className="flex flex-col gap-2.5 px-5 py-4">
              <div className="flex items-center justify-between"><h2 className="m-0 text-base font-bold">Admin review</h2>{s.reviewed_at ? <Chip tone="ok">Reviewed {fmtDateTime(s.reviewed_at)}</Chip> : missing ? <Chip tone="warn">Not reviewed</Chip> : null}</div>
              <Field label="Note (visible to admins)"><textarea rows={3} value={note ?? s.review_note ?? ''} onChange={(e) => setNote(e.target.value)} className={textareaCls} /></Field>
              <Button variant="primary" disabled={review.isPending} onClick={() => review.mutate(true)}>{s.count_shift2 ? "Mark as reviewed" : "Mark as reviewed · count Shift 2 again"}</Button>
              {s.after_break_at && s.closure === 'missing_clock_out' && <Button disabled={review.isPending} onClick={() => review.mutate(false)}>Count Shift 2 as 0h</Button>}
              {!confirmCancel ? (
                <Button variant="danger" onClick={() => setConfirmCancel(true)}>Cancel session</Button>
              ) : (
                <div className="flex flex-col gap-2 rounded-xl bg-bad-bg p-3">
                  <Field label="Reason for cancelling (required)"><textarea rows={2} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className={textareaCls} /></Field>
                  <div className="flex gap-2"><Button onClick={() => setConfirmCancel(false)}>Keep session</Button><Button variant="danger" disabled={!cancelReason.trim() || cancel.isPending} onClick={() => cancel.mutate()}>Cancel session</Button></div>
                  <p className="m-0 text-xs text-bad">The day will count as not attended. This can't be undone.</p>
                </div>
              )}
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}
