import { Link } from 'react-router-dom';
import { fmtDate } from '../lib/format';
import { cycleLabel, rupiah, useMyBilling } from '../lib/billing';
import { useMyOrg } from '../lib/org';
import { Card, Chip, Loading } from './ui';

const d = (x: string | null) => (x ? fmtDate(x, { weekday: false }) : '—');

/** Settings: the company's plan, paid-until date and invoices. */
export default function MyPlanCard() {
  const org = useMyOrg();
  const b = useMyBilling();
  if (org.data?.is_founding) return null;
  return (
    <Card className="p-4">
      <h2 className="m-0 text-base font-bold">Plan &amp; billing</h2>
      {b.isLoading || !b.data ? <Loading /> : <>
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <div><span className="text-muted">Plan </span><b>{b.data.plan_name ?? 'Free'}</b> <span className="text-muted">· {b.data.max_employees == null ? 'unlimited employees' : `up to ${b.data.max_employees} employee${b.data.max_employees === 1 ? '' : 's'}`}{b.data.billing_cycle ? ` · ${cycleLabel(b.data.billing_cycle).toLowerCase()}` : ''}</span></div>
          {b.data.paid_until && <div><span className="text-muted">Paid until </span><b>{d(b.data.paid_until)}</b></div>}
          {b.data.state === 'grace' && <Chip tone="warn">Payment overdue · pay by {d(b.data.grace_ends)}</Chip>}
        </div>
        {b.data.plan_code === 'free' && <p className="m-0 mt-2 text-xs text-subtle">The free plan is for trying Pegaway. To add more employees, contact Pegaway at pesan.arif@gmail.com for a paid plan.</p>}
        {b.data.invoices.length > 0 && (
          <table className="t mt-3">
            <thead><tr><th scope="col">Invoice</th><th scope="col">Period</th><th scope="col" className="text-right">Amount</th><th scope="col">Status</th></tr></thead>
            <tbody>
              {b.data.invoices.map((i) => (
                <tr key={i.id}>
                  <th scope="row"><Link to={`/invoice/${i.id}`} target="_blank" className="num font-semibold">{i.number}</Link></th>
                  <td className="text-xs">{i.plan_name} · {cycleLabel(i.billing_cycle)}<div className="text-subtle">{d(i.period_start)} – {d(i.period_end)}</div></td>
                  <td className="num text-right">{rupiah(i.amount)}</td>
                  <td>{i.status === 'paid' ? <Chip tone="ok">Paid</Chip> : <Chip tone="warn">Due {d(i.due_date)}</Chip>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </>}
    </Card>
  );
}
