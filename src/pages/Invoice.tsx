import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { fmtDate } from '../lib/format';
import { cycleLabel, rupiah, type Invoice as Inv, type Seller } from '../lib/billing';

/** Printable invoice. "Download PDF" uses the browser's Save as PDF. */
export default function Invoice() {
  const { id } = useParams();
  const q = useQuery({
    queryKey: ['invoice', id],
    queryFn: async () => must(await supabase.rpc('get_invoice', { p_invoice: id })) as Inv & { seller: Seller },
  });
  const inv = q.data;
  useEffect(() => { if (inv) document.title = `${inv.number} · ${inv.buyer_name}`; }, [inv]);

  if (q.isLoading) return <div className="p-10 text-sm text-muted">Loading invoice…</div>;
  if (q.error || !inv) return <div className="p-10 text-sm text-bad">{friendlyError(q.error) || 'Invoice not found.'} <Link to="/">Back</Link></div>;
  const s = inv.seller;
  const d = (x: string) => fmtDate(x, { weekday: false });
  const free = inv.months_granted - inv.months_billed;
  const stamp = inv.status === 'paid' ? { text: 'PAID', cls: 'border-ok text-ok' } : inv.status === 'void' ? { text: 'VOID', cls: 'border-subtle text-subtle' } : null;

  return (
    <div className="min-h-full bg-page py-8 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[800px] items-center justify-between px-4 print:hidden">
        <button type="button" onClick={() => history.back()} className="border-0 bg-transparent p-0 text-sm font-semibold text-primary">‹ Back</button>
        <button type="button" onClick={() => window.print()} className="h-10 rounded-xl border-0 bg-primary px-4 text-sm font-bold text-white">Download PDF</button>
      </div>
      <article className="relative mx-auto max-w-[800px] bg-white p-12 text-[13px] leading-relaxed text-ink shadow-sm print:max-w-none print:p-0 print:shadow-none">
        {stamp && <div className={`absolute top-12 right-12 rotate-[-8deg] rounded-lg border-4 px-4 py-1 text-2xl font-black tracking-widest ${stamp.cls}`}>{stamp.text}</div>}
        <header className="flex items-start justify-between gap-6 border-b border-line pb-6">
          <div>
            <div className="flex items-center gap-2"><img src="/brand/pegaway-icon.svg" alt="" className="h-8 w-8" /><span className="text-lg font-extrabold">Pegaway</span></div>
            <div className="mt-3 font-bold">{s.seller_name}</div>
            {s.seller_address && <div className="whitespace-pre-line text-muted">{s.seller_address}</div>}
            {s.seller_tax_id && <div className="text-muted">NPWP {s.seller_tax_id}</div>}
            <div className="text-muted">{[s.seller_email, s.seller_phone].filter(Boolean).join(' · ')}</div>
          </div>
          <div className="text-right">
            <h1 className="m-0 text-3xl font-black tracking-tight">INVOICE</h1>
            <div className="num mt-1 font-bold">{inv.number}</div>
            <div className="mt-3 text-muted">Issued {d(inv.issued_at.slice(0, 10))}</div>
            <div className="font-semibold">Due {d(inv.due_date)}</div>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-6 py-6">
          <div><div className="text-xs font-bold tracking-wide text-subtle uppercase">Bill to</div><div className="mt-1 font-bold">{inv.buyer_name}</div>{inv.buyer_email && <div className="text-muted">{inv.buyer_email}</div>}</div>
          <div><div className="text-xs font-bold tracking-wide text-subtle uppercase">Service period</div><div className="mt-1 font-bold">{d(inv.period_start)} – {d(inv.period_end)}</div><div className="text-muted">{cycleLabel(inv.billing_cycle)} subscription</div></div>
        </section>

        <table className="w-full border-collapse">
          <thead><tr className="border-y border-line text-left text-xs tracking-wide text-subtle uppercase"><th className="py-2.5 font-bold">Description</th><th className="py-2.5 text-right font-bold">Qty</th><th className="py-2.5 pl-6 text-right font-bold">Price</th><th className="py-2.5 text-right font-bold">Amount</th></tr></thead>
          <tbody>
            <tr className="border-b border-line align-top">
              <td className="py-3.5 pr-4"><div className="font-bold">Pegaway {inv.plan_name}</div><div className="text-muted">{inv.max_employees == null ? 'Unlimited employee accounts' : `Up to ${inv.max_employees} employee accounts`} · attendance app and admin panel</div>{free > 0 && <div className="mt-0.5 text-ok">Yearly: {inv.months_granted} months for the price of {inv.months_billed}</div>}</td>
              <td className="num py-3.5 text-right">{inv.months_billed} mo</td>
              <td className="num py-3.5 pl-6 text-right">{rupiah(inv.unit_price)}</td>
              <td className="num py-3.5 text-right font-semibold">{rupiah(inv.amount)}</td>
            </tr>
          </tbody>
          <tfoot><tr><td colSpan={3} className="pt-4 text-right font-bold">Total</td><td className="num pt-4 text-right text-xl font-black">{rupiah(inv.amount)}</td></tr></tfoot>
        </table>

        <section className="mt-8 grid grid-cols-2 gap-6 rounded-xl bg-page p-5 print:border print:border-line print:bg-white">
          <div>
            <div className="text-xs font-bold tracking-wide text-subtle uppercase">Pay by bank transfer</div>
            {s.bank_name ? <><div className="mt-1 font-bold">{s.bank_name}</div><div className="num text-base font-bold">{s.bank_account_number}</div><div className="text-muted">a.n. {s.bank_account_name}</div></>
              : <div className="mt-1 text-bad">Bank details not set yet (Platform › Billing details).</div>}
          </div>
          <div className="text-muted">
            Please include <b className="text-ink">{inv.number}</b> in the transfer note and send the receipt to {s.seller_email ?? 'us'}{s.seller_phone ? ` or ${s.seller_phone}` : ''}.
            {inv.status === 'paid' && inv.paid_at && <div className="mt-2 font-semibold text-ok">Paid on {d(inv.paid_at.slice(0, 10))}. Thank you!</div>}
          </div>
        </section>
        {s.invoice_note && <p className="mt-6 whitespace-pre-line text-muted">{s.invoice_note}</p>}
        <footer className="mt-10 border-t border-line pt-4 text-xs text-subtle">Accounts stay active until the end of the paid period, plus 7 days to pay a renewal invoice.</footer>
      </article>
    </div>
  );
}
