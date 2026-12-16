import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { addDays, csvDownload, fmtDate, fmtDuration, fmtTime, todayWib } from '../lib/format';
import { Button, Card, Chip, EmpCell, Empty, ErrorBox, Field, inputCls, Loading, PageHeader, SearchInput, Select, StorageImage } from '../components/ui';

interface Visit {
  id: string; employee_id: string; client_name: string; client_company_name: string; client_address: string; contact_name: string | null; contact_phone: string | null; contact_email: string | null;
  check_in_at: string; check_in_selfie_path: string; check_out_at: string | null; check_out_selfie_path: string | null; visit_notes: string | null; photo_paths: string[] | null; status: string;
  cancellation_reason: string | null; profiles: { full_name: string | null; employee_code: string | null } | null;
}
const TONE: Record<string, 'ok' | 'info' | 'mute'> = { completed: 'ok', in_progress: 'info', cancelled: 'mute' };
const LABEL: Record<string, string> = { completed: 'Completed', in_progress: 'In progress', cancelled: 'Cancelled' };

export default function ClientVisits() {
  const today = todayWib();
  const [from, setFrom] = useState(addDays(today, -14));
  const [to, setTo] = useState(today);
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [selId, setSelId] = useState<string | null>(null);
  const data = useQuery({
    queryKey: ['visits', from, to, status],
    queryFn: async () => {
      let qb = supabase.from('client_visits').select('id, employee_id, client_name, client_company_name, client_address, contact_name, contact_phone, contact_email, check_in_at, check_in_selfie_path, check_out_at, check_out_selfie_path, visit_notes, photo_paths, status, cancellation_reason, profiles!client_visits_employee_id_fkey(full_name, employee_code)')
        .gte('check_in_at', from + 'T00:00:00+07:00').lte('check_in_at', to + 'T23:59:59+07:00').order('check_in_at', { ascending: false }).limit(300);
      if (status !== 'all') qb = qb.eq('status', status);
      return must(await qb) as unknown as Visit[];
    },
  });
  const rows = useMemo(() => (data.data ?? []).filter((v) => !q || `${v.client_company_name} ${v.client_name} ${v.profiles?.full_name}`.toLowerCase().includes(q.toLowerCase())), [data.data, q]);
  const sel = rows.find((r) => r.id === selId) ?? null;
  const dur = (v: Visit) => (v.check_out_at ? (new Date(v.check_out_at).getTime() - new Date(v.check_in_at).getTime()) / 1000 : null);
  const exportCsv = () => csvDownload(`client-visits-${from}-${to}.csv`, [
    ['Date', 'Employee', 'Company', 'Client', 'Address', 'Check-in', 'Check-out', 'Duration (min)', 'Status', 'Notes'],
    ...rows.map((v) => [v.check_in_at.slice(0, 10), v.profiles?.full_name, v.client_company_name, v.client_name, v.client_address, fmtTime(v.check_in_at), fmtTime(v.check_out_at), dur(v) ? Math.round(dur(v)! / 60) : '', LABEL[v.status] ?? v.status, v.visit_notes]),
  ]);
  return (
    <>
      <PageHeader title="Client visits" sub="Visits recorded from the app with check-in and check-out selfies" actions={<Button onClick={exportCsv} disabled={!rows.length}>Export CSV</Button>} />
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <Field label="From"><input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className={`${inputCls} h-10`} /></Field>
        <Field label="To"><input type="date" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} className={`${inputCls} h-10`} /></Field>
        <Select label="Status" value={status} onChange={setStatus} options={[{ value: 'all', label: 'All statuses' }, { value: 'in_progress', label: 'In progress' }, { value: 'completed', label: 'Completed' }, { value: 'cancelled', label: 'Cancelled' }]} />
        <div className="flex-1" />
        <SearchInput value={q} onChange={setQ} placeholder="Search client or employee" />
      </Card>
      <div className="flex flex-wrap items-start gap-5">
        <Card className="min-w-0 flex-[999_1_560px] overflow-hidden">
          {data.isLoading ? <Loading /> : data.error ? <div className="p-4"><ErrorBox error={friendlyError(data.error)} onRetry={() => data.refetch()} /></div> : rows.length === 0 ? <Empty title="No visits in this period" /> : (
            <div className="overflow-x-auto">
              <table className="t min-w-[760px]">
                <thead><tr><th scope="col" style={{ width: '11%' }}>Date</th><th scope="col" style={{ width: '19%' }}>Employee</th><th scope="col" style={{ width: '26%' }}>Client</th><th scope="col" style={{ width: '15%' }}>Check-in → out</th><th scope="col" style={{ width: '10%' }}>Duration</th><th scope="col" style={{ width: '7%' }}>Photos</th><th scope="col" style={{ width: '12%' }}>Status</th></tr></thead>
                <tbody>
                  {rows.map((v) => (
                    <tr key={v.id} className={`clickable ${selId === v.id ? 'selected' : ''}`} onClick={() => setSelId(v.id)}>
                      <td>{fmtDate(v.check_in_at.slice(0, 10), { year: false })}</td>
                      <th scope="row"><EmpCell name={v.profiles?.full_name} code={v.profiles?.employee_code} /></th>
                      <td><div className="flex flex-col"><span className="font-semibold">{v.client_company_name}</span><span className="text-xs text-subtle">{v.client_name}</span></div></td>
                      <td className="num">{fmtTime(v.check_in_at)} → {fmtTime(v.check_out_at)}</td>
                      <td className="num">{v.status === 'in_progress' ? 'running' : fmtDuration(dur(v))}</td>
                      <td className="num">{v.photo_paths?.length ?? 0}</td>
                      <td><Chip tone={TONE[v.status] ?? 'mute'}>{LABEL[v.status] ?? v.status}</Chip></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        {sel && (
          <Card className="flex min-w-0 flex-[1_1_300px] flex-col gap-3 px-5 py-4">
            <div className="flex items-center justify-between"><h2 className="m-0 text-base font-bold">{sel.client_company_name}</h2><Chip tone={TONE[sel.status] ?? 'mute'}>{LABEL[sel.status] ?? sel.status}</Chip></div>
            <p className="m-0 text-[13px] text-muted">{sel.profiles?.full_name} · {fmtDate(sel.check_in_at.slice(0, 10))} · {fmtTime(sel.check_in_at)} → {fmtTime(sel.check_out_at)}</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1"><StorageImage bucket="attendance-evidence" path={sel.check_in_selfie_path} alt="Check-in selfie" className="h-24 w-full" /><span className="text-xs text-muted">Check-in · {fmtTime(sel.check_in_at)}</span></div>
              <div className="flex flex-col gap-1"><StorageImage bucket="attendance-evidence" path={sel.check_out_selfie_path} alt="Check-out selfie" className="h-24 w-full" /><span className="text-xs text-muted">Check-out · {fmtTime(sel.check_out_at)}</span></div>
            </div>
            <div className="text-[13px] leading-relaxed"><b>Address</b><br />{sel.client_address}</div>
            <div className="text-[13px] leading-relaxed"><b>Contact</b><br />{[sel.client_name, sel.contact_name, sel.contact_phone, sel.contact_email].filter(Boolean).join(' · ')}</div>
            {sel.visit_notes && <div className="text-[13px] leading-relaxed"><b>Notes</b><br />{sel.visit_notes}</div>}
            {sel.cancellation_reason && <div className="text-[13px] leading-relaxed text-bad"><b>Cancelled</b><br />{sel.cancellation_reason}</div>}
            {!!sel.photo_paths?.length && <div className="grid grid-cols-3 gap-1.5">{sel.photo_paths.map((p) => <StorageImage key={p} bucket="attendance-evidence" path={p} alt="Visit photo" className="h-16 w-full" />)}</div>}
          </Card>
        )}
      </div>
    </>
  );
}
