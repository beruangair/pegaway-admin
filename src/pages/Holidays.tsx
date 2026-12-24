import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, must, friendlyError } from '../lib/supabase';
import { fmtDate, todayWib } from '../lib/format';
import { Button, Card, Drawer, Empty, Field, inputCls, Loading, PageHeader, toast } from '../components/ui';

interface Holiday { holiday_date: string; name: string }

export default function Holidays() {
  const qc = useQueryClient();
  const [hol, setHol] = useState<Holiday | null>(null);
  const year = Number(todayWib().slice(0, 4));

  const holidays = useQuery({
    queryKey: ['holidays'],
    queryFn: async () => must(await supabase.from('public_holidays').select('holiday_date, name').gte('holiday_date', `${year}-01-01`).order('holiday_date')) as Holiday[],
  });

  const saveHol = useMutation({
    mutationFn: async (h: Holiday) => must(await supabase.from('public_holidays').upsert({ holiday_date: h.holiday_date, name: h.name.trim() }, { onConflict: 'organization_id,holiday_date' })),
    onSuccess: () => { toast('Holiday saved'); setHol(null); qc.invalidateQueries({ queryKey: ['holidays'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });
  const delHol = useMutation({
    mutationFn: async (d: string) => must(await supabase.from('public_holidays').delete().eq('holiday_date', d)),
    onSuccess: () => { toast('Holiday removed'); qc.invalidateQueries({ queryKey: ['holidays'] }); },
    onError: (e) => toast(friendlyError(e), 'bad'),
  });

  return (
    <>
      <PageHeader title="Holidays" sub="No Clock In or reminders on these dates; they don't count as absent."
        actions={<Button variant="primary" onClick={() => setHol({ holiday_date: todayWib(), name: '' })}>Add holiday</Button>} />

      <Card className="overflow-hidden">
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
