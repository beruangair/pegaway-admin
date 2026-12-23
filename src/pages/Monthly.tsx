import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { csvDownload, fmtDuration, monthLabel, todayWib } from '../lib/format';
import { Button, Card, EmpCell, Empty, ErrorBox, Field, inputCls, Loading, PageHeader, SearchInput, Stat } from '../components/ui';

interface Row { employee_id: string; full_name: string | null; employee_code: string | null; scheduled_days: number; days_so_far: number; present: number; late: number; missing: number; leave_days: number; absent: number; worked_seconds: number; overtime_seconds: number }

// Attendance states use the status colors of the CMS, each with a label in the legend and tooltip.
const SEG = [
  { key: 'onTime', label: 'On time', color: '#059669' },
  { key: 'late', label: 'Late', color: '#F59E0B' },
  { key: 'leave', label: 'Leave', color: '#4C7DF5' },
  { key: 'absent', label: 'Absent', color: '#DC2626' },
] as const;
type SegKey = (typeof SEG)[number]['key'];
const TARGET_H = 8;

function parts(r: Row): Record<SegKey, number> {
  return { onTime: Math.max(0, r.present - r.late), late: r.late, leave: r.leave_days, absent: r.absent };
}
function rate(r: Row) {
  const due = r.days_so_far - r.leave_days;
  return due > 0 ? Math.round((r.present / due) * 100) : null;
}
function pct(r: Row) {
  const target = (r.days_so_far - r.leave_days) * TARGET_H * 3600;
  return target > 0 ? Math.round((Number(r.worked_seconds) / target) * 100) : null;
}
const hours = (s: number) => `${(s / 3600).toFixed(1).replace(/\.0$/, '')}h`;

function Legend() {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-muted">
      {SEG.map((s) => <li key={s.key} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: s.color }} />{s.label}</li>)}
    </ul>
  );
}

/** One horizontal stacked bar of workdays, 2px gaps between segments, hover tooltip. */
function DaysBar({ r, height = 10 }: { r: Row; height?: number }) {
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

/** Progress toward the 8h-per-workday target; the 100% mark is a thin tick. */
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

export default function Monthly() {
  const [month, setMonth] = useState(todayWib().slice(0, 7));
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const data = useQuery({
    queryKey: ['monthly', month],
    queryFn: async () => must(await supabase.rpc('admin_monthly_recap', { p_month: month + '-01' })) as Row[],
  });
  const all = data.data ?? [];
  const rows = useMemo(() => all.filter((r) => !q || `${r.full_name} ${r.employee_code}`.toLowerCase().includes(q.toLowerCase())), [all, q]);
  const tot = rows.reduce((a, r) => ({ present: a.present + r.present, late: a.late + r.late, missing: a.missing + r.missing, leave: a.leave + r.leave_days, absent: a.absent + r.absent, due: a.due + Math.max(0, r.days_so_far - r.leave_days), worked: a.worked + Number(r.worked_seconds), ot: a.ot + Number(r.overtime_seconds) }), { present: 0, late: 0, missing: 0, leave: 0, absent: 0, due: 0, worked: 0, ot: 0 });
  const sched = all[0]?.scheduled_days ?? 0;
  const soFar = all[0]?.days_so_far ?? 0;
  const attRate = tot.due ? Math.round((tot.present / tot.due) * 100) : null;
  const ranked = [...rows].sort((a, b) => (rate(a) ?? 101) - (rate(b) ?? 101) || (b.absent + b.late) - (a.absent + a.late));

  const exportCsv = () => csvDownload(`monthly-${month}.csv`, [
    ['Month', 'Employee', 'ID', 'Workdays so far', 'Present', 'Late', 'Missing', 'Leave', 'Absent', 'Attendance %', 'Counted (h)', 'Overtime (h)', 'Of target %'],
    ...rows.map((r) => [month, r.full_name, r.employee_code, r.days_so_far, r.present, r.late, r.missing, r.leave_days, r.absent, rate(r) ?? '', (Number(r.worked_seconds) / 3600).toFixed(2), (Number(r.overtime_seconds) / 3600).toFixed(2), pct(r) ?? '']),
  ]);

  const body = data.isLoading ? <Card><Loading text="Calculating the month…" /></Card>
    : data.error ? <Card className="p-4"><ErrorBox error={friendlyError(data.error)} onRetry={() => data.refetch()} /></Card>
    : all.length === 0 ? <Card><Empty title="No scheduled employees" /></Card>
    : (
      <>
        <section aria-label="Month in numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label="Attendance rate" value={attRate == null ? '—' : `${attRate}%`} note={`${tot.present} of ${tot.due} workdays present`} tone={attRate == null ? 'mute' : attRate >= 95 ? 'ok' : attRate >= 80 ? 'warn' : 'bad'} />
          <Stat label="Counted hours" value={hours(tot.worked)} note={rows.length ? `avg ${hours(tot.worked / rows.length)} per employee` : undefined} />
          <Stat label="Late Clock In" value={tot.late} note={tot.present ? `${Math.round((tot.late / tot.present) * 100)}% of present days` : 'no present days yet'} tone="warn" />
          <Stat label="Absent" value={tot.absent} note={`${tot.leave} day${tot.leave === 1 ? '' : 's'} on approved leave`} tone="bad" />
          <Stat label="Overtime" value={tot.ot ? hours(tot.ot) : '0h'} note={`${rows.filter((r) => Number(r.overtime_seconds) > 0).length} of ${rows.length} employees`} tone="info" />
        </section>

        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="m-0 text-[15px] font-extrabold">Workdays by employee</h2>
              <p className="m-0 mt-0.5 text-xs text-subtle">Lowest attendance first · hover a segment for the count</p>
            </div>
            <Legend />
          </div>
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {ranked.slice(0, 10).map((r) => (
              <li key={r.employee_id} className="grid grid-cols-[minmax(120px,200px)_1fr_56px] items-center gap-4">
                <button type="button" onClick={() => nav(`/employees/${r.employee_id}`)} className="truncate border-0 bg-transparent p-0 text-left text-[13px] font-semibold text-ink hover:text-primary">{r.full_name || 'Unnamed'}</button>
                <DaysBar r={r} height={14} />
                <span className="num text-right text-xs font-bold text-muted">{rate(r) == null ? '—' : `${rate(r)}%`}</span>
              </li>
            ))}
          </ol>
          {ranked.length > 10 && <p className="m-0 mt-3 text-xs text-subtle">Showing the 10 lowest of {ranked.length}. The table below lists everyone.</p>}
        </Card>

        <Card className="overflow-hidden">
          {rows.length === 0 ? <Empty title="No employee matches the search" /> : (
            <div className="overflow-x-auto">
              <table className="t min-w-[1040px]">
                <colgroup>
                  <col style={{ width: '20%' }} /><col style={{ width: '17%' }} /><col style={{ width: '6%' }} /><col style={{ width: '7%' }} /><col style={{ width: '6%' }} /><col style={{ width: '7%' }} /><col style={{ width: '11%' }} /><col style={{ width: '9%' }} /><col style={{ width: '17%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">Employee</th><th scope="col">Workdays</th>
                    <th scope="col" className="text-center">Late</th><th scope="col" className="text-center">Missing</th><th scope="col" className="text-center">Leave</th><th scope="col" className="text-center">Absent</th>
                    <th scope="col" className="text-right">Counted</th><th scope="col" className="text-right">Overtime</th><th scope="col">Of {TARGET_H}h target</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.employee_id} className="clickable" onClick={() => nav(`/employees/${r.employee_id}`)}>
                      <th scope="row"><EmpCell name={r.full_name} code={r.employee_code} /></th>
                      <td>
                        <div className="mb-1.5 flex items-baseline justify-between text-xs"><span><b className="num text-ink">{r.present}</b><span className="text-subtle"> / {Math.max(0, r.days_so_far - r.leave_days)} present</span></span><span className="num font-bold text-muted">{rate(r) == null ? '' : `${rate(r)}%`}</span></div>
                        <DaysBar r={r} height={6} />
                      </td>
                      <td className="num text-center"><Count v={r.late} warn /></td><td className="num text-center"><Count v={r.missing} warn /></td>
                      <td className="num text-center"><Count v={r.leave_days} /></td><td className="num text-center">{r.absent ? <span className="font-bold text-bad">{r.absent}</span> : <Count v={0} />}</td>
                      <td className="num text-right font-bold">{fmtDuration(Number(r.worked_seconds))}</td>
                      <td className="num text-right text-muted">{fmtDuration(Number(r.overtime_seconds))}</td>
                      <td><TargetBar value={pct(r)} /></td>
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
                    <td className="border-t border-line" />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Card>
        <p className="m-0 text-xs leading-relaxed text-subtle">
          <b>Workdays</b>: present out of workdays due so far (approved leave excluded). <b>Missing</b>: sessions closed without Break or Clock Out. <b>Absent</b>: past workdays with no session and no approved leave. <b>Target</b>: {TARGET_H}h per workday due, leave excluded.
        </p>
      </>
    );

  return (
    <>
      <PageHeader title="Monthly recap" sub={`${monthLabel(month)} · ${soFar} of ${sched} scheduled workdays so far (holidays excluded)`} actions={<Button onClick={exportCsv} disabled={!rows.length}>Export CSV</Button>} />
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <Field label="Month"><input type="month" value={month} max={todayWib().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} className={`${inputCls} h-10`} /></Field>
        <div className="flex-1" />
        <SearchInput value={q} onChange={setQ} placeholder="Search name or ID" />
      </Card>
      {body}
    </>
  );
}
