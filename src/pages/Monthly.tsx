import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase, friendlyError } from '../lib/supabase';
import { addDays, fmtDate, fmtDuration, todayWib } from '../lib/format';
import { attendancePct as rate, exportPeriodXlsx, targetPct as pct, useDays, usePeriod, useRecap, type DayRow, type RecapRow } from '../lib/recap';
import { Button, Card, EmpCell, Empty, ErrorBox, Loading, PageHeader, SearchInput, Stat, toast } from '../components/ui';

// Attendance states use the status colors of the CMS, each with a label in the legend and tooltip.
const SEG = [
  { key: 'onTime', label: 'On time', color: '#059669' },
  { key: 'late', label: 'Late', color: '#F59E0B' },
  { key: 'leave', label: 'Leave', color: '#4C7DF5' },
  { key: 'absent', label: 'Absent', color: '#DC2626' },
] as const;
type SegKey = (typeof SEG)[number]['key'];

function parts(r: RecapRow): Record<SegKey, number> {
  return { onTime: Math.max(0, r.present - r.late), late: r.late, leave: Number(r.leave_days), absent: r.absent };
}
const hours = (s: number) => `${(Number(s) / 3600).toFixed(1).replace(/\.0$/, '')}h`;

function Legend() {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-muted">
      {SEG.map((s) => <li key={s.key} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: s.color }} />{s.label}</li>)}
    </ul>
  );
}

/** One horizontal stacked bar of workdays, 2px gaps between segments, hover tooltip. */
function DaysBar({ r, height = 10 }: { r: RecapRow; height?: number }) {
  const [hover, setHover] = useState<SegKey | null>(null);
  const p = parts(r);
  const total = SEG.reduce((a, s) => a + p[s.key], 0);
  if (!total) return <div className="rounded-full bg-line-soft" style={{ height }} aria-label="No workdays yet" />;
  const shown = SEG.filter((s) => p[s.key] > 0);
  return (
    <div className="relative" onMouseLeave={() => setHover(null)}>
      <div className="flex gap-[2px]" style={{ height }} role="img" aria-label={shown.map((s) => `${s.label} ${p[s.key]}`).join(', ')}>
        {shown.map((s, i) => (
          <div key={s.key} onMouseEnter={() => setHover(s.key)}
            className={`${i === 0 ? 'rounded-l-full' : ''} ${i === shown.length - 1 ? 'rounded-r-full' : ''} transition-opacity`}
            style={{ flex: p[s.key], background: s.color, opacity: hover && hover !== s.key ? 0.35 : 1, minWidth: 4 }} />
        ))}
      </div>
      {hover && (
        <div className="pointer-events-none absolute bottom-full left-0 z-10 mb-2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-xs text-white shadow-lg">
          <b>{SEG.find((s) => s.key === hover)!.label}</b> · {p[hover]} of {total} days
        </div>
      )}
    </div>
  );
}

/** Progress toward the scheduled hours of the workdays due so far. */
function TargetBar({ value }: { value: number | null }) {
  if (value == null) return <span className="text-subtle">—</span>;
  const tone = value >= 95 ? '#059669' : value >= 80 ? '#F59E0B' : '#DC2626';
  const ink = value >= 95 ? 'text-ok' : value >= 80 ? 'text-warn-strong' : 'text-bad';
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative h-2 flex-1 rounded-full bg-line-soft">
        <div className="h-2 rounded-full" style={{ width: `${Math.min(value, 100)}%`, background: tone, minWidth: value > 0 ? 4 : 0 }} />
      </div>
      <span className={`num w-10 text-right text-xs font-bold ${ink}`}>{value}%</span>
    </div>
  );
}

const Count = ({ v, warn }: { v: number; warn?: boolean }) =>
  v ? <span className={warn ? 'font-bold text-warn-strong' : 'font-semibold'}>{v}</span> : <span className="text-[#CBD5E1]">0</span>;

/** Daily columns: how many scheduled employees were on time, late, on leave or absent. */
function DailyChart({ days }: { days: DayRow[] }) {
  const [hover, setHover] = useState<string | null>(null);
  const cols = useMemo(() => {
    const m = new Map<string, { date: string; holiday: boolean; due: boolean; v: Record<SegKey, number> }>();
    for (const r of days) {
      const c = m.get(r.business_date) ?? { date: r.business_date, holiday: true, due: false, v: { onTime: 0, late: 0, leave: 0, absent: 0 } };
      if (r.day_status !== 'holiday') c.holiday = false;
      if (r.is_due) c.due = true;
      if (r.day_status === 'on_leave') c.v.leave++;
      else if (r.clock_in_at) c.v[r.late_minutes > 0 ? 'late' : 'onTime']++;
      else if (r.day_status === 'absent' && r.is_due) c.v.absent++;
      m.set(r.business_date, c);
    }
    return [...m.values()];
  }, [days]);
  if (!cols.length) return <Empty title="No scheduled workdays in this period" />;
  const max = Math.max(1, ...cols.map((c) => SEG.reduce((a, s) => a + c.v[s.key], 0)));
  const H = 140;
  const hv = cols.find((c) => c.date === hover);
  return (
    <div className="relative" onMouseLeave={() => setHover(null)}>
      <div className="flex items-end gap-1 border-b border-line" style={{ height: H + 8 }} role="img" aria-label="Daily attendance counts for the period">
        {cols.map((c) => {
          const total = SEG.reduce((a, s) => a + c.v[s.key], 0);
          const shown = SEG.filter((s) => c.v[s.key] > 0);
          return (
            <div key={c.date} onMouseEnter={() => setHover(c.date)} className="group flex h-full min-w-0 flex-1 cursor-default flex-col-reverse items-stretch pt-2">
              {c.holiday ? <div className="mx-auto mb-0 h-1.5 w-1.5 rounded-full bg-[#CBD5E1]" title="Holiday" />
                : !c.due ? <div className="rounded-t-[4px] border border-dashed border-line" style={{ height: 18 }} />
                : shown.map((s, i) => (
                  <div key={s.key} className={i === shown.length - 1 ? 'rounded-t-[4px]' : ''}
                    style={{ height: Math.max(3, (c.v[s.key] / max) * H - 2), marginTop: 2, background: s.color, opacity: hover && hover !== c.date ? 0.4 : 1 }} />
                ))}
              {c.due && !c.holiday && total === 0 && <div className="h-[3px] rounded bg-line" />}
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-1 text-[10px] text-subtle">
        {cols.map((c, i) => <div key={c.date} className="num min-w-0 flex-1 text-center">{i % Math.ceil(cols.length / 16) === 0 ? Number(c.date.slice(8)) : ''}</div>)}
      </div>
      {hv && (
        <div className="pointer-events-none absolute top-0 right-0 z-10 rounded-lg bg-ink px-3 py-2 text-xs text-white shadow-lg">
          <div className="mb-1 font-bold">{fmtDate(hv.date, { year: false })}</div>
          {hv.holiday ? 'Holiday' : !hv.due ? 'Upcoming' : SEG.map((s) => (
            <div key={s.key} className="flex items-center gap-2"><span className="h-2 w-2 rounded-[2px]" style={{ background: s.color }} /><span className="flex-1">{s.label}</span><b className="num ml-4">{hv.v[s.key]}</b></div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Monthly() {
  const today = todayWib();
  const [ref, setRef] = useState<string>(today);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const period = usePeriod(ref);
  const p = period.data;
  const data = useRecap(p);
  const days = useDays(p);
  const company = useQuery({ queryKey: ['app-settings'], queryFn: async () => (await supabase.from('app_settings').select('key, value')).data ?? [] });
  const companyName = (company.data as { key: string; value: string | null }[] | undefined)?.find((s) => s.key === 'company_name')?.value || 'Pegaway';

  const all = data.data ?? [];
  const rows = useMemo(() => all.filter((r) => !q || `${r.full_name} ${r.employee_code}`.toLowerCase().includes(q.toLowerCase())), [all, q]);
  const tot = rows.reduce((a, r) => ({ present: a.present + r.present, late: a.late + r.late, missing: a.missing + r.missing, leave: a.leave + Number(r.leave_days), absent: a.absent + r.absent, due: a.due + Math.max(0, r.due_days - Number(r.leave_days)), worked: a.worked + Number(r.worked_seconds), ot: a.ot + Number(r.overtime_seconds), target: a.target + Number(r.target_seconds) }), { present: 0, late: 0, missing: 0, leave: 0, absent: 0, due: 0, worked: 0, ot: 0, target: 0 });
  const attRate = tot.due ? Math.round((tot.present / tot.due) * 100) : null;
  const ranked = [...rows].sort((a, b) => (rate(a) ?? 101) - (rate(b) ?? 101) || (b.absent + b.late) - (a.absent + a.late));
  const isCurrent = !!p && p.period_start <= today && today <= p.period_end;
  const isFuture = !!p && p.period_start > today;

  const exportXlsx = async () => {
    if (!p) return;
    setBusy(true);
    try { await exportPeriodXlsx(companyName, p, rows, (days.data ?? []).filter((d) => rows.some((r) => r.employee_id === d.employee_id))); }
    catch (e) { toast(friendlyError(e), 'bad'); }
    finally { setBusy(false); }
  };

  const loading = period.isLoading || data.isLoading;
  const err = period.error || data.error;
  const body = loading ? <Card><Loading text="Calculating the period…" /></Card>
    : err ? <Card className="p-4"><ErrorBox error={friendlyError(err)} onRetry={() => { period.refetch(); data.refetch(); }} /></Card>
    : all.length === 0 ? <Card><Empty title="No scheduled employees in this period" /></Card>
    : (
      <>
        <section aria-label="Period in numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label="Attendance rate" value={attRate == null ? '—' : `${attRate}%`} note={`${tot.present} of ${tot.due} workdays present`} tone={attRate == null ? 'mute' : attRate >= 95 ? 'ok' : attRate >= 80 ? 'warn' : 'bad'} />
          <Stat label="Counted hours" value={hours(tot.worked)} note={tot.target ? `${Math.round((tot.worked / tot.target) * 100)}% of ${hours(tot.target)} scheduled` : 'no hours due yet'} />
          <Stat label="Late Clock In" value={tot.late} note={tot.present ? `${Math.round((tot.late / tot.present) * 100)}% of present days` : 'no present days yet'} tone="warn" />
          <Stat label="Absent" value={tot.absent} note={`${tot.leave} day${tot.leave === 1 ? '' : 's'} on approved leave`} tone="bad" />
          <Stat label="Overtime" value={tot.ot ? hours(tot.ot) : '0h'} note={`${rows.filter((r) => Number(r.overtime_seconds) > 0).length} of ${rows.length} employees`} tone="info" />
        </section>

        <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="m-0 text-[15px] font-extrabold">Day by day</h2>
                <p className="m-0 mt-0.5 text-xs text-subtle">Employees per workday · dot = holiday · dashed = upcoming</p>
              </div>
              <Legend />
            </div>
            {days.isLoading ? <Loading /> : days.error ? <ErrorBox error={friendlyError(days.error)} onRetry={() => days.refetch()} /> : <DailyChart days={(days.data ?? []).filter((d) => rows.some((r) => r.employee_id === d.employee_id))} />}
          </Card>
          <Card className="p-5">
            <div className="mb-4">
              <h2 className="m-0 text-[15px] font-extrabold">Workdays by employee</h2>
              <p className="m-0 mt-0.5 text-xs text-subtle">Lowest attendance first · hover for the count</p>
            </div>
            <ol className="m-0 flex list-none flex-col gap-3 p-0">
              {ranked.slice(0, 8).map((r) => (
                <li key={r.employee_id} className="grid grid-cols-[minmax(90px,150px)_1fr_44px] items-center gap-3">
                  <button type="button" onClick={() => nav(`/employees/${r.employee_id}`)} className="truncate border-0 bg-transparent p-0 text-left text-[13px] font-semibold text-ink hover:text-primary">{r.full_name || 'Unnamed'}</button>
                  <DaysBar r={r} height={12} />
                  <span className="num text-right text-xs font-bold text-muted">{rate(r) == null ? '—' : `${rate(r)}%`}</span>
                </li>
              ))}
            </ol>
            {ranked.length > 8 && <p className="m-0 mt-3 text-xs text-subtle">Showing the 8 lowest of {ranked.length}. The table lists everyone.</p>}
          </Card>
        </div>

        <Card className="overflow-hidden">
          {rows.length === 0 ? <Empty title="No employee matches the search" /> : (
            <div className="overflow-x-auto">
              <table className="t min-w-[1100px]">
                <colgroup>
                  <col style={{ width: '19%' }} /><col style={{ width: '16%' }} /><col style={{ width: '6%' }} /><col style={{ width: '7%' }} /><col style={{ width: '6%' }} /><col style={{ width: '7%' }} /><col style={{ width: '10%' }} /><col style={{ width: '9%' }} /><col style={{ width: '20%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">Employee</th><th scope="col">Workdays</th>
                    <th scope="col" className="text-center">Late</th><th scope="col" className="text-center">Missing</th><th scope="col" className="text-center">Leave</th><th scope="col" className="text-center">Absent</th>
                    <th scope="col" className="text-right">Counted</th><th scope="col" className="text-right">Overtime</th><th scope="col">Of scheduled hours</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.employee_id} className="clickable" onClick={() => nav(`/employees/${r.employee_id}`)}>
                      <th scope="row"><EmpCell name={r.full_name} code={[r.employee_code, r.schedule_name].filter(Boolean).join(' · ')} /></th>
                      <td>
                        <div className="mb-1.5 flex items-baseline justify-between text-xs"><span><b className="num text-ink">{r.present}</b><span className="text-subtle"> / {Math.max(0, r.due_days - Number(r.leave_days))} present</span></span><span className="num font-bold text-muted">{rate(r) == null ? '' : `${rate(r)}%`}</span></div>
                        <DaysBar r={r} height={6} />
                      </td>
                      <td className="num text-center"><Count v={r.late} warn /></td><td className="num text-center"><Count v={r.missing} warn /></td>
                      <td className="num text-center"><Count v={Number(r.leave_days)} /></td><td className="num text-center">{r.absent ? <span className="font-bold text-bad">{r.absent}</span> : <Count v={0} />}</td>
                      <td className="num text-right font-bold">{fmtDuration(Number(r.worked_seconds))}</td>
                      <td className="num text-right text-muted">{fmtDuration(Number(r.overtime_seconds))}</td>
                      <td>
                        <TargetBar value={pct(r)} />
                        <div className="num mt-1 text-[11px] text-subtle">of {hours(r.target_seconds)}{isCurrent ? ` so far · ${hours(r.period_target_seconds)} in period` : ''}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-[#F8FAFC] text-[13px]">
                    <th scope="row" className="border-t border-line px-3.5 py-3 text-left">Total · {rows.length} employee{rows.length === 1 ? '' : 's'}</th>
                    <td className="num border-t border-line px-3.5 py-3 text-xs"><b className="text-ink">{tot.present}</b><span className="text-subtle"> / {tot.due} present</span></td>
                    {[tot.late, tot.missing, tot.leave, tot.absent].map((v, i) => <td key={i} className="num border-t border-line px-3.5 py-3 text-center font-bold">{v}</td>)}
                    <td className="num border-t border-line px-3.5 py-3 text-right font-extrabold">{fmtDuration(tot.worked)}</td>
                    <td className="num border-t border-line px-3.5 py-3 text-right font-bold">{fmtDuration(tot.ot)}</td>
                    <td className="num border-t border-line px-3.5 py-3 text-xs text-subtle">{tot.target ? `${Math.round((tot.worked / tot.target) * 100)}% of ${hours(tot.target)}` : ''}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Card>
        <p className="m-0 text-xs leading-relaxed text-subtle">
          <b>Workdays</b>: present out of workdays due so far (approved leave excluded). <b>Missing</b>: sessions closed without Break or Clock Out. <b>Absent</b>: past workdays with no session and no approved leave. <b>Scheduled hours</b>: each employee's own schedule (single session minus the automatic break, split = Shift 1 + Shift 2); holidays and leave count 0, half-day leave counts half.
        </p>
      </>
    );

  const label = p ? `${fmtDate(p.period_start, { weekday: false, year: p.period_start.slice(0, 4) !== p.period_end.slice(0, 4) })} – ${fmtDate(p.period_end, { weekday: false })}` : '…';
  return (
    <>
      <PageHeader title="Payroll recap"
        sub={p ? `${p.start_day === 1 ? 'Calendar month' : `Payroll period starts on day ${p.start_day}`} · change it in Settings` : ' '}
        actions={<Button variant="primary" onClick={exportXlsx} disabled={!rows.length || busy || days.isLoading}>{busy ? 'Preparing…' : 'Export Excel'}</Button>} />
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="flex items-center gap-1.5" role="group" aria-label="Payroll period">
          <Button size="sm" aria-label="Previous period" disabled={!p} onClick={() => p && setRef(addDays(p.period_start, -1))}>‹</Button>
          <div className="min-w-[210px] px-2 text-center">
            <div className="num text-[15px] font-extrabold">{label}</div>
            <div className="text-xs text-subtle">{isCurrent ? 'Current period' : isFuture ? 'Upcoming period' : 'Closed period'}</div>
          </div>
          <Button size="sm" aria-label="Next period" disabled={!p || isCurrent || isFuture} onClick={() => p && setRef(addDays(p.period_end, 1))}>›</Button>
          {!isCurrent && <Button size="sm" variant="ghost" onClick={() => setRef(today)}>Current</Button>}
        </div>
        <div className="flex-1" />
        <SearchInput value={q} onChange={setQ} placeholder="Search name or ID" />
      </Card>
      {body}
    </>
  );
}
