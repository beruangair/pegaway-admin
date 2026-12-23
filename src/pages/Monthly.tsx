import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { csvDownload, fmtDuration, monthLabel, todayWib } from '../lib/format';
import { Button, Card, Chip, EmpCell, Empty, ErrorBox, Field, inputCls, Loading, PageHeader, SearchInput } from '../components/ui';

interface Row { employee_id: string; full_name: string | null; employee_code: string | null; scheduled_days: number; days_so_far: number; present: number; late: number; missing: number; leave_days: number; absent: number; worked_seconds: number; overtime_seconds: number }

export default function Monthly() {
  const [month, setMonth] = useState(todayWib().slice(0, 7));
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const data = useQuery({
    queryKey: ['monthly', month],
    queryFn: async () => must(await supabase.rpc('admin_monthly_recap', { p_month: month + '-01' })) as Row[],
  });
  const rows = useMemo(() => (data.data ?? []).filter((r) => !q || `${r.full_name} ${r.employee_code}`.toLowerCase().includes(q.toLowerCase())), [data.data, q]);
  const tot = rows.reduce((a, r) => ({ present: a.present + r.present, late: a.late + r.late, missing: a.missing + r.missing, leave: a.leave + r.leave_days, absent: a.absent + r.absent, worked: a.worked + Number(r.worked_seconds), ot: a.ot + Number(r.overtime_seconds) }), { present: 0, late: 0, missing: 0, leave: 0, absent: 0, worked: 0, ot: 0 });
  const sched = rows[0]?.scheduled_days ?? 0;
  const soFar = rows[0]?.days_so_far ?? 0;
  const pct = (r: Row) => {
    const target = (r.days_so_far - r.leave_days) * 8 * 3600;
    return target > 0 ? Math.round((Number(r.worked_seconds) / target) * 100) : null;
  };
  const exportCsv = () => csvDownload(`monthly-${month}.csv`, [
    ['Month', 'Employee', 'ID', 'Workdays so far', 'Present', 'Late', 'Missing', 'Leave', 'Absent', 'Counted (h)', 'Overtime (h)', 'Of target %'],
    ...rows.map((r) => [month, r.full_name, r.employee_code, r.days_so_far, r.present, r.late, r.missing, r.leave_days, r.absent, (Number(r.worked_seconds) / 3600).toFixed(2), (Number(r.overtime_seconds) / 3600).toFixed(2), pct(r) ?? '']),
  ]);
  const th = 'text-right';
  return (
    <>
      <PageHeader title="Monthly recap" sub={`${monthLabel(month)} · ${sched} scheduled workdays (minus holidays) · ${soFar} so far · target 8h per workday`} actions={<Button onClick={exportCsv} disabled={!rows.length}>Export CSV</Button>} />
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <Field label="Month"><input type="month" value={month} max={todayWib().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} className={`${inputCls} h-10`} /></Field>
        <div className="flex-1" />
        <SearchInput value={q} onChange={setQ} placeholder="Search name or ID" />
      </Card>
      <Card className="overflow-hidden">
        {data.isLoading ? <Loading text="Calculating the month…" /> : data.error ? <div className="p-4"><ErrorBox error={friendlyError(data.error)} onRetry={() => data.refetch()} /></div> : rows.length === 0 ? <Empty title="No scheduled employees" /> : (
          <div className="overflow-x-auto">
            <table className="t min-w-[980px]">
              <thead><tr>
                <th scope="col" style={{ width: '20%' }}>Employee</th><th scope="col" className={th} style={{ width: '8%' }}>Present</th><th scope="col" className={th} style={{ width: '7%' }}>Late</th><th scope="col" className={th} style={{ width: '9%' }}>Missing</th>
                <th scope="col" className={th} style={{ width: '7%' }}>Leave</th><th scope="col" className={th} style={{ width: '8%' }}>Absent</th><th scope="col" className={th} style={{ width: '14%' }}>Counted hours</th><th scope="col" className={th} style={{ width: '12%' }}>Overtime</th><th scope="col" className={th} style={{ width: '15%' }}>Of target so far</th>
              </tr></thead>
              <tbody>
                {rows.map((r) => {
                  const p = pct(r);
                  return (
                    <tr key={r.employee_id} className="clickable" onClick={() => nav(`/employees/${r.employee_id}`)}>
                      <th scope="row"><EmpCell name={r.full_name} code={r.employee_code} /></th>
                      <td className="num text-right">{r.present}</td><td className="num text-right">{r.late}</td><td className="num text-right">{r.missing}</td><td className="num text-right">{r.leave_days}</td><td className="num text-right">{r.absent}</td>
                      <td className="num text-right font-bold">{fmtDuration(Number(r.worked_seconds))}</td><td className="num text-right">{fmtDuration(Number(r.overtime_seconds))}</td>
                      <td className="text-right">{p == null ? '—' : <Chip tone={p >= 95 ? 'ok' : p >= 80 ? 'warn' : 'bad'}>{p}%</Chip>}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr className="border-t border-line">
                <th scope="row" className="border-t border-line px-3.5 py-3 text-left text-[13px]">Total · {rows.length}</th>
                {[tot.present, tot.late, tot.missing, tot.leave, tot.absent].map((v, i) => <td key={i} className="num border-t border-line px-3.5 py-3 text-right font-bold">{v}</td>)}
                <td className="num border-t border-line px-3.5 py-3 text-right font-extrabold">{fmtDuration(tot.worked)}</td><td className="num border-t border-line px-3.5 py-3 text-right font-bold">{fmtDuration(tot.ot)}</td><td className="border-t border-line" />
              </tr></tfoot>
            </table>
          </div>
        )}
      </Card>
      <p className="m-0 text-xs text-subtle">Present = days with a Clock In. Missing = sessions closed without Break or Clock Out. Absent = past workdays with no session and no approved leave. Target excludes leave days.</p>
    </>
  );
}
