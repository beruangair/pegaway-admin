import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { codeFromName, useLeaveTypes, type LeaveType } from '../lib/leaveTypes';
import { Button, Card, Chip, Drawer, Empty, Field, inputCls, Loading, toast } from './ui';

type Form = Omit<LeaveType, 'sort_order'> & { isNew: boolean };
const blank: Form = { code: '', name: '', requires_attachment: false, counts_against_annual: false, allows_half_day: false, is_active: true, isNew: true };

function Check({ label, hint, checked, disabled, onChange }: { label: string; hint: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={`flex items-start gap-3 rounded-xl border border-line p-3 ${disabled ? 'opacity-60' : 'cursor-pointer hover:bg-[#F8FAFC]'}`}>
      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span><span className="block text-[13px] font-semibold text-ink">{label}</span><span className="block text-xs text-subtle">{hint}</span></span>
    </label>
  );
}

export default function LeaveTypes() {
  const qc = useQueryClient();
  const types = useLeaveTypes();
  const [form, setForm] = useState<Form | null>(null);
  const list = types.data ?? [];
  const annualTaken = list.some((t) => t.counts_against_annual);

  const save = useMutation({
    mutationFn: async (f: Form) => {
      const row = { name: f.name.trim(), requires_attachment: f.requires_attachment, counts_against_annual: f.counts_against_annual, allows_half_day: f.allows_half_day, is_active: f.is_active };
      if (f.isNew) {
        const code = codeFromName(f.name);
        if (list.some((t) => t.code === code)) throw new Error('A leave type with this name already exists.');
        must(await supabase.from('leave_types').insert({ ...row, code, sort_order: 100 + list.length }));
      } else {
        must(await supabase.from('leave_types').update(row).eq('code', f.code));
      }
    },
    onSuccess: () => { toast('Leave type saved'); setForm(null); qc.invalidateQueries({ queryKey: ['leave-types'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  const isAnnual = form?.code === 'annual';
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 pt-4 pb-3">
        <div><h2 className="m-0 text-base font-bold">Leave types</h2><p className="mt-0.5 mb-0 text-xs text-subtle">What employees can choose in the app's leave form. Turn a type off instead of deleting it, so past requests keep their name.</p></div>
        <Button variant="primary" onClick={() => setForm({ ...blank })}>New leave type</Button>
      </div>
      {types.isLoading ? <Loading /> : list.length === 0 ? <Empty title="No leave types yet" /> : (
        <table className="t">
          <thead><tr><th scope="col" style={{ width: '30%' }}>Name</th><th scope="col" style={{ width: '50%' }}>Rules</th><th scope="col" style={{ width: '10%' }}>Status</th><th scope="col" style={{ width: '10%' }}><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {list.map((t) => (
              <tr key={t.code} className="clickable" onClick={() => setForm({ ...t, isNew: false })}>
                <th scope="row"><div className="font-semibold">{t.name}</div><div className="text-xs text-subtle">{t.code}</div></th>
                <td><div className="flex flex-wrap gap-1.5">
                  {t.counts_against_annual && <Chip tone="info">Uses annual balance</Chip>}
                  {t.allows_half_day && <Chip>Half day allowed</Chip>}
                  {t.requires_attachment && <Chip tone="warn">Attachment required</Chip>}
                  {!t.counts_against_annual && !t.allows_half_day && !t.requires_attachment && <span className="text-subtle">Full days, no attachment</span>}
                </div></td>
                <td>{t.is_active ? <Chip tone="ok">Active</Chip> : <Chip>Off</Chip>}</td>
                <td className="text-right"><Button size="sm" variant="ghost">Edit</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Drawer open={form != null} onClose={() => setForm(null)} title={form?.isNew ? 'New leave type' : 'Edit leave type'}>
        {form && (
          <>
            <Field label="Name"><input value={form.name} maxLength={60} placeholder="e.g. Marriage leave" onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} /></Field>
            {form.isNew && form.name.trim() && <p className="-mt-2 m-0 text-xs text-subtle">Code: <b>{codeFromName(form.name)}</b> (used in exports; cannot be changed later)</p>}
            <Check label="Uses the annual leave balance" hint={isAnnual ? 'Annual leave always uses the yearly balance.' : annualTaken && !form.counts_against_annual ? 'Days are taken from the same yearly balance as annual leave.' : 'Days are taken from the yearly balance.'}
              checked={form.counts_against_annual} disabled={isAnnual} onChange={(v) => setForm({ ...form, counts_against_annual: v })} />
            <Check label="Half day allowed" hint="Employees can request half a workday." checked={form.allows_half_day} onChange={(v) => setForm({ ...form, allows_half_day: v })} />
            <Check label="Attachment required" hint="For example a doctor's letter. The request cannot be sent without a photo or file." checked={form.requires_attachment} onChange={(v) => setForm({ ...form, requires_attachment: v })} />
            <Check label="Active" hint={isAnnual ? 'Annual leave stays available.' : 'Turned off types disappear from the app; past requests keep their name.'} checked={form.is_active} disabled={isAnnual} onChange={(v) => setForm({ ...form, is_active: v })} />
            <Button variant="primary" disabled={!form.name.trim() || save.isPending} onClick={() => save.mutate(form)}>{save.isPending ? 'Saving…' : 'Save leave type'}</Button>
          </>
        )}
      </Drawer>
    </Card>
  );
}
