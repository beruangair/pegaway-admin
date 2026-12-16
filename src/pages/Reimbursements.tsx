import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { csvDownload, fmtDate, fmtDateTime, fmtMoney, fmtTime, todayWib } from '../lib/format';
import { usePendingCounts } from '../lib/queries';
import { Button, Card, Chip, EmpCell, Empty, ErrorBox, Field, Loading, PageHeader, SearchInput, Stat, StorageImage, Tabs, textareaCls, toast } from '../components/ui';

type Tab = 'pending' | 'approved' | 'paid' | 'rejected' | 'all';
interface Reimb {
  id: string; employee_id: string; category: string; expense_date: string; amount: number; currency: string; description: string; client_visit_id: string | null; receipt_paths: string[];
  status: string; decision_reason: string | null; reviewed_at: string | null; paid_at: string | null; created_at: string;
  employee: { full_name: string | null; employee_code: string | null } | null;
  client_visits: { client_company_name: string; check_in_at: string } | null;
}
const CAT: Record<string, string> = { transport: 'Transport', meal: 'Meal', internet: 'Internet', parking: 'Parking', other: 'Other' };
const TONE: Record<string, 'warn' | 'info' | 'ok' | 'bad' | 'mute'> = { pending: 'warn', approved: 'info', paid: 'ok', rejected: 'bad', cancelled: 'mute' };
const LABEL: Record<string, string> = { pending: 'Pending', approved: 'Approved · to pay', paid: 'Paid', rejected: 'Rejected', cancelled: 'Cancelled' };

export default function Reimbursements() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const counts = usePendingCounts();
  const [tab, setTab] = useState<Tab>('pending');
  const [q, setQ] = useState('');
  const [selId, setSelId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const monthStart = todayWib().slice(0, 7) + '-01';

  const list = useQuery({
    queryKey: ['reimb', tab],
    queryFn: async () => {
      let qb = supabase.from('reimbursements').select('id, employee_id, category, expense_date, amount, currency, description, client_visit_id, receipt_paths, status, decision_reason, reviewed_at, paid_at, created_at, employee:profiles!reimbursements_employee_id_fkey(full_name, employee_code), client_visits(client_company_name, check_in_at)')
        .order('created_at', { ascending: tab === 'pending' || tab === 'approved' }).limit(300);
      if (tab !== 'all') qb = qb.eq('status', tab);
      return must(await qb) as unknown as Reimb[];
    },
  });
  const totals = useQuery({
    queryKey: ['reimb-totals', monthStart],
    queryFn: async () => {
      const rows = must(await supabase.from('reimbursements').select('amount, status, paid_at').or(`status.in.(pending,approved),paid_at.gte.${monthStart}T00:00:00+07:00`)) as { amount: number; status: string; paid_at: string | null }[];
      const sum = (f: (r: { status: string }) => boolean) => rows.filter(f).reduce((a, r) => a + Number(r.amount), 0);
      return { pending: sum((r) => r.status === 'pending'), toPay: sum((r) => r.status === 'approved'), paid: sum((r) => r.status === 'paid'), paidCount: rows.filter((r) => r.status === 'paid').length };
    },
  });

  const rows = useMemo(() => (list.data ?? []).filter((r) => !q || `${r.employee?.full_name} ${r.employee?.employee_code} ${r.description}`.toLowerCase().includes(q.toLowerCase())), [list.data, q]);
  const sel = rows.find((r) => r.id === selId) ?? rows[0] ?? null;
  useEffect(() => setReason(''), [sel?.id]);

  const update = useMutation({
    mutationFn: async ({ r, status }: { r: Reimb; status: 'approved' | 'rejected' | 'paid' }) => {
      const patch: Record<string, unknown> = { status };
      if (status !== 'paid') Object.assign(patch, { reviewed_by: session!.user.id, reviewed_at: new Date().toISOString(), decision_reason: reason.trim() || null });
      else patch.paid_at = new Date().toISOString();
      must(await supabase.from('reimbursements').update(patch).eq('id', r.id).eq('status', status === 'paid' ? 'approved' : 'pending').select('id').single());
      return status;
    },
    onSuccess: (s) => {
      toast(s === 'paid' ? 'Marked as paid' : s === 'approved' ? 'Approved · now in "To pay"' : 'Rejected');
      setSelId(null);
      qc.invalidateQueries({ queryKey: ['reimb'] }); qc.invalidateQueries({ queryKey: ['reimb-totals'] }); qc.invalidateQueries({ queryKey: ['pending-counts'] });
    },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  const exportCsv = () => csvDownload(`reimbursements-${tab}.csv`, [
    ['Employee', 'ID', 'Category', 'Date', 'Amount', 'Currency', 'Description', 'Status', 'Paid at'],
    ...rows.map((r) => [r.employee?.full_name, r.employee?.employee_code, CAT[r.category] ?? r.category, r.expense_date, r.amount, r.currency, r.description, r.status, r.paid_at ?? '']),
  ]);
  const t = totals.data;
  const c = counts.data;

  return (
    <>
      <PageHeader title="Reimbursements" sub="Expense claims from the app. Approve first, then mark as paid after the transfer." actions={<Button onClick={exportCsv} disabled={!rows.length}>Export CSV</Button>} />
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Waiting for approval" value={t ? fmtMoney(t.pending) : '—'} note={`${c?.reimb ?? 0} claims`} tone="warn" />
        <Stat label="Approved, not paid" value={t ? fmtMoney(t.toPay) : '—'} note={`${c?.reimbToPay ?? 0} claims`} tone="info" />
        <Stat label="Paid this month" value={t ? fmtMoney(t.paid) : '—'} note={`${t?.paidCount ?? 0} claims`} tone="ok" />
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs<Tab> value={tab} onChange={(v) => { setTab(v); setSelId(null); }} items={[{ value: 'pending', label: 'Pending', count: c?.reimb }, { value: 'approved', label: 'To pay', count: c?.reimbToPay }, { value: 'paid', label: 'Paid' }, { value: 'rejected', label: 'Rejected' }, { value: 'all', label: 'All' }]} />
        <SearchInput value={q} onChange={setQ} placeholder="Search employee or description" />
      </div>
      <div className="flex flex-wrap items-start gap-5">
        <Card className="min-w-0 flex-[999_1_560px] overflow-hidden">
          {list.isLoading ? <Loading /> : list.error ? <div className="p-4"><ErrorBox error={friendlyError(list.error)} onRetry={() => list.refetch()} /></div> : rows.length === 0 ? <Empty title="Nothing here" /> : (
            <div className="overflow-x-auto">
              <table className="t min-w-[720px]">
                <thead><tr><th scope="col" style={{ width: '21%' }}>Employee</th><th scope="col" style={{ width: '11%' }}>Category</th><th scope="col" style={{ width: '12%' }}>Date</th><th scope="col" className="text-right" style={{ width: '14%' }}>Amount</th><th scope="col" style={{ width: '22%' }}>Description</th><th scope="col" className="text-right" style={{ width: '6%' }}>Files</th><th scope="col" style={{ width: '14%' }}>Status</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className={`clickable ${sel?.id === r.id ? 'selected' : ''}`} onClick={() => setSelId(r.id)}>
                      <th scope="row"><EmpCell name={r.employee?.full_name} code={r.employee?.employee_code} /></th>
                      <td>{CAT[r.category] ?? r.category}</td>
                      <td>{fmtDate(r.expense_date, { year: false })}</td>
                      <td className="num text-right font-bold">{fmtMoney(r.amount, r.currency)}</td>
                      <td><span className="line-clamp-2">{r.description}</span></td>
                      <td className="num text-right">{r.receipt_paths?.length ?? 0}</td>
                      <td><Chip tone={TONE[r.status] ?? 'mute'}>{r.status === 'paid' && r.paid_at ? `Paid · ${fmtDate(r.paid_at.slice(0, 10), { year: false, weekday: false })}` : LABEL[r.status] ?? r.status}</Chip></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        {sel && (
          <Card className="flex min-w-0 flex-[1_1_300px] flex-col gap-3 p-5">
            <div className="flex items-center justify-between"><h2 className="m-0 text-[17px] font-bold">{fmtMoney(sel.amount, sel.currency)}</h2><Chip tone={TONE[sel.status] ?? 'mute'}>{LABEL[sel.status] ?? sel.status}</Chip></div>
            <p className="m-0 text-[13px] text-muted">{sel.employee?.full_name} · {CAT[sel.category] ?? sel.category} · {fmtDate(sel.expense_date)}</p>
            <div className="grid grid-cols-2 gap-2">{sel.receipt_paths.map((p) => p.toLowerCase().endsWith('.pdf')
              ? <a key={p} href="#" onClick={async (e) => { e.preventDefault(); const { data } = await supabase.storage.from('reimbursement-receipts').createSignedUrl(p, 600); if (data) window.open(data.signedUrl, '_blank'); }} className="flex h-32 items-center justify-center rounded-xl bg-line text-xs font-bold">Open PDF</a>
              : <StorageImage key={p} bucket="reimbursement-receipts" path={p} alt="Receipt" className="h-32 w-full" />)}</div>
            <div className="text-[13px] leading-relaxed"><b>Description</b><br />{sel.description}</div>
            {sel.client_visits && <div className="text-[13px]">Linked visit · <b>{sel.client_visits.client_company_name}</b>, {fmtDate(sel.client_visits.check_in_at.slice(0, 10), { year: false })} {fmtTime(sel.client_visits.check_in_at)}</div>}
            <div className="text-xs text-subtle">Sent {fmtDateTime(sel.created_at)}{sel.reviewed_at ? ` · reviewed ${fmtDateTime(sel.reviewed_at)}` : ''}</div>
            {sel.status === 'pending' && (
              <>
                <Field label="Note (required to reject)"><textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className={textareaCls} /></Field>
                <div className="flex gap-2.5">
                  <Button variant="danger" className="flex-1" disabled={update.isPending || !reason.trim()} onClick={() => update.mutate({ r: sel, status: 'rejected' })}>Reject</Button>
                  <Button variant="primary" className="flex-1" disabled={update.isPending} onClick={() => update.mutate({ r: sel, status: 'approved' })}>Approve</Button>
                </div>
              </>
            )}
            {sel.status === 'approved' && <Button variant="primary" disabled={update.isPending} onClick={() => update.mutate({ r: sel, status: 'paid' })}>Mark as paid</Button>}
            {sel.decision_reason && <div className="text-[13px]"><b>Note:</b> {sel.decision_reason}</div>}
          </Card>
        )}
      </div>
    </>
  );
}
