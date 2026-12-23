import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { fmtDate, todayWib } from '../lib/format';
import { Button, Card, Drawer, Empty, ErrorBox, Field, inputCls, Loading, PageHeader, toast } from '../components/ui';
import WorkSchedules from '../components/WorkSchedules';
import { useWorkSchedules, workdaysLabel } from '../lib/schedules';

interface Shift { id: string; code: string; name: string; start_time_dst: string; end_time_dst: string; start_time_standard: string; end_time_standard: string; paired_shift_id: string | null; is_active: boolean }
interface Holiday { holiday_date: string; name: string }

const hm = (t: string) => t.slice(0, 5).replace(/^00:00$/, '24:00');

function chicagoOffset(d: Date) {
  const s = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', timeZoneName: 'shortOffset' }).formatToParts(d).find((p) => p.type === 'timeZoneName')?.value ?? '';
  return s;
}
function season() {
  // Sample each day at 12:00 UTC (06:00/07:00 in Chicago), after the 02:00 local switch.
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T12:00:00Z');
  const jan = new Date(Date.UTC(today.getUTCFullYear(), 0, 15, 12));
  const cur = chicagoOffset(today);
  const isDst = cur !== chicagoOffset(jan);
  const day = (n: number) => new Date(today.getTime() + n * 86400_000);
  let since: string | null = null, next: string | null = null;
  for (let i = 1; i < 370; i++) {
    if (!since && chicagoOffset(day(-i)) !== cur) since = day(-i + 1).toISOString().slice(0, 10);
    if (!next && chicagoOffset(day(i)) !== cur) next = day(i).toISOString().slice(0, 10);
    if (since && next) break;
  }
  return { isDst, since, next };
}

export default function Schedule() {
  const qc = useQueryClient();
  const s = season();
  const [edit, setEdit] = useState<Shift | null>(null);
  const [hol, setHol] = useState<Holiday | null>(null);
  const year = Number(todayWib().slice(0, 4));

  const shifts = useQuery({ queryKey: ['shifts'], queryFn: async () => must(await supabase.from('shifts').select('*').order('code')) as Shift[] });
  const holidays = useQuery({
    queryKey: ['holidays'],
    queryFn: async () => must(await supabase.from('public_holidays').select('holiday_date, name').gte('holiday_date', `${year}-01-01`).order('holiday_date')) as Holiday[],
  });

  const saveShift = useMutation({
    mutationFn: async (x: Shift) => must(await supabase.rpc('admin_update_shift_times', { p_shift_id: x.id, p_start_dst: x.start_time_dst, p_end_dst: x.end_time_dst, p_start_standard: x.start_time_standard, p_end_standard: x.end_time_standard })),
    onSuccess: () => { toast('Shift times saved · future schedules updated'); setEdit(null); qc.invalidateQueries({ queryKey: ['shifts'] }); qc.invalidateQueries({ queryKey: ['daily'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const saveHol = useMutation({
    mutationFn: async (h: Holiday) => must(await supabase.from('public_holidays').upsert({ holiday_date: h.holiday_date, name: h.name.trim() }, { onConflict: 'holiday_date' })),
    onSuccess: () => { toast('Holiday saved'); setHol(null); qc.invalidateQueries({ queryKey: ['holidays'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const delHol = useMutation({
    mutationFn: async (d: string) => must(await supabase.from('public_holidays').delete().eq('holiday_date', d)),
    onSuccess: () => { toast('Holiday removed'); qc.invalidateQueries({ queryKey: ['holidays'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  const pair = (shifts.data ?? []).filter((x) => x.is_active);
  const s1 = pair.find((x) => x.paired_shift_id);
  const s2 = pair.find((x) => x.id === s1?.paired_shift_id);
  const now = (x?: Shift) => x ? (s.isDst ? `${hm(x.start_time_dst)} – ${hm(x.end_time_dst)}` : `${hm(x.start_time_standard)} – ${hm(x.end_time_standard)}`) : '—';
  const split = useWorkSchedules().data?.find((x) => x.policy_type === 'split' && x.is_active);
  const rules: [string, string][] = [
    ['Workdays', split ? workdaysLabel(split.workdays) : 'Mon – Fri'],
    ['Clock In opens', `${split?.clock_in_open_before_minutes ?? 15} min early`],
    ['After Break opens', `${split?.after_break_open_before_minutes ?? 15} min early`],
    ['Clock In tolerance', `${split?.late_tolerance_minutes ?? 15} min`],
    ['Counted per shift', 'max 4h'],
    ['Overtime', 'after Clock Out · max 4h/day'],
    ['Workday closes', `${split?.clock_in_open_before_minutes ?? 15} min before next Shift 1`],
  ];

  return (
    <>
      <PageHeader title="Schedules & holidays" sub="Work schedules, split-shift times and public holidays · all times WIB" />
      <WorkSchedules />
      <h2 className="m-0 mt-2 text-lg font-extrabold">Split shift (Shift 1 + Shift 2)</h2>
      <p className="m-0 -mt-2 text-[13px] text-muted">Split-shift times follow US Daylight Saving Time (America/Chicago).</p>
      <section className="flex flex-wrap items-center gap-3 rounded-2xl bg-brand-surface px-5 py-4 text-white">
        <div className="flex min-w-[260px] flex-1 flex-col gap-0.5">
          <span className="text-xs font-bold tracking-[.05em] text-primary-soft">CURRENT SEASON</span>
          <span className="text-xl font-extrabold">{s.isDst ? 'US Daylight Saving Time' : 'US Standard Time'}</span>
          <span className="text-[13px] text-primary-soft">Since {fmtDate(s.since)} · {s.isDst ? 'DST ends' : 'DST resumes'} {fmtDate(s.next)}</span>
        </div>
        <span className="rounded-xl bg-white/15 px-3 py-2 text-sm font-bold">Shift 1 {now(s1)}</span>
        <span className="rounded-xl bg-white/15 px-3 py-2 text-sm font-bold">Shift 2 {now(s2)}</span>
      </section>

      <div className="flex flex-wrap items-start gap-5">
        <Card className="min-w-0 flex-[999_1_520px] overflow-hidden">
          <div className="flex items-center justify-between px-4 pt-4 pb-3"><h2 className="m-0 text-base font-bold">Shift times (WIB)</h2><span className="text-xs text-subtle">Changes apply from tomorrow</span></div>
          {shifts.isLoading ? <Loading /> : shifts.error ? <div className="p-4"><ErrorBox error={friendlyError(shifts.error)} /></div> : (
            <table className="t">
              <thead><tr><th scope="col" style={{ width: '24%' }}>Shift</th><th scope="col" style={{ width: '29%' }}>During US DST</th><th scope="col" style={{ width: '29%' }}>US Standard Time</th><th scope="col" style={{ width: '18%' }}><span className="sr-only">Edit</span></th></tr></thead>
              <tbody>
                {[s1, s2].filter(Boolean).map((x, i) => (
                  <tr key={x!.id}><th scope="row" className="font-bold">Shift {i + 1}<div className="text-xs font-normal text-subtle">{x!.name}</div></th><td className="num">{hm(x!.start_time_dst)} – {hm(x!.end_time_dst)}</td><td className="num">{hm(x!.start_time_standard)} – {hm(x!.end_time_standard)}</td><td><Button size="sm" variant="ghost" onClick={() => setEdit({ ...x! })}>Edit</Button></td></tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card className="min-w-0 flex-[1_1_320px] px-5 py-4">
          <h2 className="m-0 mb-1.5 text-base font-bold">Split-shift rules</h2>
          {rules.map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-line-soft py-2 text-sm last:border-0"><span className="text-muted">{k}</span><span className="text-right font-semibold">{v}</span></div>)}
          <p className="mt-2 mb-0 text-xs text-subtle">Workdays and windows are edited in Work schedules above. Shift caps and overtime limits are set by the backend.</p>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 pt-4 pb-3">
          <div><h2 className="m-0 text-base font-bold">Public holidays</h2><p className="mt-0.5 mb-0 text-xs text-subtle">No Clock In or reminders on these dates; they don't count as absent.</p></div>
          <Button variant="primary" onClick={() => setHol({ holiday_date: todayWib(), name: '' })}>Add holiday</Button>
        </div>
        {holidays.isLoading ? <Loading /> : (holidays.data ?? []).length === 0 ? <Empty title="No holidays from this year" /> : (
          <table className="t">
            <thead><tr><th scope="col" style={{ width: '26%' }}>Date</th><th scope="col" style={{ width: '56%' }}>Name</th><th scope="col" style={{ width: '18%' }}><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {holidays.data!.map((h) => (
                <tr key={h.holiday_date}><td className="num">{fmtDate(h.holiday_date)}</td><th scope="row" className="font-semibold">{h.name}</th>
                  <td><div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setHol({ ...h })}>Edit</Button><Button size="sm" variant="ghost" className="text-bad" disabled={delHol.isPending} onClick={() => confirm(`Remove ${h.name}?`) && delHol.mutate(h.holiday_date)}>Remove</Button></div></td></tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Drawer open={!!edit} onClose={() => setEdit(null)} title={`Edit ${edit?.name ?? 'shift'}`}>
        {edit && (
          <>
            <p className="m-0 text-[13px] text-muted">Times are in WIB. Shift 2 may end after midnight (e.g. 21:00 – 01:00).</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="DST start"><input type="time" value={edit.start_time_dst.slice(0, 5)} onChange={(e) => setEdit({ ...edit, start_time_dst: e.target.value })} className={inputCls} /></Field>
              <Field label="DST end"><input type="time" value={edit.end_time_dst.slice(0, 5)} onChange={(e) => setEdit({ ...edit, end_time_dst: e.target.value })} className={inputCls} /></Field>
              <Field label="Standard start"><input type="time" value={edit.start_time_standard.slice(0, 5)} onChange={(e) => setEdit({ ...edit, start_time_standard: e.target.value })} className={inputCls} /></Field>
              <Field label="Standard end"><input type="time" value={edit.end_time_standard.slice(0, 5)} onChange={(e) => setEdit({ ...edit, end_time_standard: e.target.value })} className={inputCls} /></Field>
            </div>
            <div className="rounded-xl bg-warn-bg p-3 text-xs leading-relaxed text-warn">Today's sessions keep their times. Schedules from tomorrow are recalculated, and the app picks up the new times automatically.</div>
            <Button variant="primary" disabled={saveShift.isPending} onClick={() => saveShift.mutate(edit)}>Save shift times</Button>
          </>
        )}
      </Drawer>
      <Drawer open={!!hol} onClose={() => setHol(null)} title={hol && holidays.data?.some((h) => h.holiday_date === hol.holiday_date) ? 'Edit holiday' : 'Add holiday'}>
        {hol && (
          <>
            <Field label="Date"><input type="date" value={hol.holiday_date} onChange={(e) => setHol({ ...hol, holiday_date: e.target.value })} className={inputCls} /></Field>
            <Field label="Name"><input value={hol.name} onChange={(e) => setHol({ ...hol, name: e.target.value })} placeholder="e.g. Christmas Day" className={inputCls} /></Field>
            <Button variant="primary" disabled={!hol.name.trim() || !hol.holiday_date || saveHol.isPending} onClick={() => saveHol.mutate(hol)}>Save holiday</Button>
          </>
        )}
      </Drawer>
    </>
  );
}
